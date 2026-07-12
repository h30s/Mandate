import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FakeDb } from '../testing/fake-prisma.js';

vi.mock('../db/prisma.js', async () => {
  const { createFakeDb, createFakePrisma } = await import('../testing/fake-prisma.js');
  const db = createFakeDb();
  const prisma = createFakePrisma(db);
  return { prisma, __fakeDb: db };
});

vi.mock('../cap/adapter.js', () => ({
  hireProvider: vi.fn(),
  payForOrder: vi.fn(),
  fetchDelivery: vi.fn(),
  rejectOrder: vi.fn(),
}));

import * as dbModule from '../db/prisma.js';
import * as adapterModule from '../cap/adapter.js';
import {
  triggerMandate,
  handleOutboundOrderCreated,
  handleOutboundOrderCompleted,
  handleOutboundOrderTerminalFailure,
} from './orchestrator.js';

const fakeDb = (dbModule as unknown as { __fakeDb: FakeDb }).__fakeDb;
const hireProvider = adapterModule.hireProvider as ReturnType<typeof vi.fn>;
const payForOrder = adapterModule.payForOrder as ReturnType<typeof vi.fn>;
const fetchDelivery = adapterModule.fetchDelivery as ReturnType<typeof vi.fn>;

const NOW = new Date('2026-07-12T00:00:00.000Z');

function seedMandate(overrides: {
  allowedCapabilities: string[];
  totalBudgetUsdc?: string;
  perOrderCapUsdc?: string;
  contingencyUsdc?: string;
  maxReplacementsPerCapability?: number;
  minPassingVerdicts?: number;
  denyIfCriticalFinding?: boolean;
  deadlineSeconds?: number;
  state?: string;
}) {
  const policyConfig = {
    id: 'policy_1',
    name: 'test policy',
    totalBudgetUsdc: overrides.totalBudgetUsdc ?? '100.00',
    perOrderCapUsdc: overrides.perOrderCapUsdc ?? '50.00',
    contingencyUsdc: overrides.contingencyUsdc ?? '0.00',
    maxReplacementsPerCapability: overrides.maxReplacementsPerCapability ?? 1,
    allowedCapabilities: overrides.allowedCapabilities,
    denyIfCriticalFinding: overrides.denyIfCriticalFinding ?? true,
    minPassingVerdicts: overrides.minPassingVerdicts ?? 3,
    deadlineSeconds: overrides.deadlineSeconds ?? 86400,
    createdAt: NOW,
  };
  fakeDb.policyConfigs.push(policyConfig);

  const mandate = {
    id: 'mandate_1',
    name: 'test mandate',
    repoOwner: 'acme',
    repoName: 'api',
    state: overrides.state ?? 'TRIGGERED',
    totalBudgetUsdc: policyConfig.totalBudgetUsdc,
    perOrderCapUsdc: policyConfig.perOrderCapUsdc,
    contingencyUsdc: policyConfig.contingencyUsdc,
    spentUsdc: '0.00',
    armedAt: NOW,
    acceptancePolicyJson: {},
    confirmationSentence: 'test',
    policyConfigId: policyConfig.id,
    createdAt: NOW,
    updatedAt: NOW,
  };
  fakeDb.mandates.push(mandate);
  return mandate;
}

function seedAllowlist(capability: string, serviceId: string, priceUsdc = '1.00') {
  fakeDb.allowlist.push({
    id: `allow_${serviceId}`,
    capability,
    serviceId,
    agentName: serviceId,
    priceUsdc,
    slaSeconds: 3600,
    active: true,
    verifiedLiveAt: NOW,
    notes: null,
    createdAt: NOW,
  });
}

function passingDelivery(capability: string) {
  return {
    deliverableType: 'schema' as const,
    content: { capability, verdict: 'PASS', summary: 'looks good', findings: [] as { severity: string; description: string }[] },
    contentHash: '0xhash',
    capDeliveryId: 'del_1',
    capStatus: 'completed',
  };
}

function failingDelivery(capability: string) {
  return {
    deliverableType: 'schema' as const,
    content: { capability, verdict: 'FAIL', summary: 'bad', findings: [{ severity: 'high', description: 'issue' }] },
    contentHash: '0xhash',
    capDeliveryId: 'del_1',
    capStatus: 'completed',
  };
}

function criticalDelivery(capability: string) {
  return {
    deliverableType: 'schema' as const,
    content: { capability, verdict: 'PASS', summary: 'mostly fine', findings: [{ severity: 'critical', description: 'critical issue' }] },
    contentHash: '0xhash',
    capDeliveryId: 'del_1',
    capStatus: 'completed',
  };
}

function theMandate() {
  const mandate = fakeDb.mandates[0];
  if (!mandate) throw new Error('no mandate seeded');
  return mandate;
}

/** Simulates a full CAP round trip for an order already created by hireForCapability. */
async function runOrderToCompletion(capability: string, delivery: ReturnType<typeof passingDelivery>) {
  const order = fakeDb.orders.find((o) => o.capability === capability && !o.orderId);
  if (!order) throw new Error(`no pending order found for ${capability}`);
  const capOrderId = `cap_order_${order.id}`;
  fetchDelivery.mockImplementationOnce(async () => delivery);
  await handleOutboundOrderCreated(capOrderId, order.negotiationId ?? undefined);
  await handleOutboundOrderCompleted(capOrderId);
  return order.id;
}

beforeEach(() => {
  fakeDb.mandates.length = 0;
  fakeDb.policyConfigs.length = 0;
  fakeDb.orders.length = 0;
  fakeDb.deliveries.length = 0;
  fakeDb.receiptEntries.length = 0;
  fakeDb.allowlist.length = 0;

  hireProvider.mockReset().mockImplementation(async (req: { ourOrderId: string }) => {
    const negotiationId = `neg_${req.ourOrderId}`;
    const prisma = (dbModule as unknown as { prisma: ReturnType<typeof import('../testing/fake-prisma.js').createFakePrisma> }).prisma;
    await prisma.order.update({ where: { id: req.ourOrderId }, data: { negotiationId, status: 'creating' } });
    return { ourOrderId: req.ourOrderId, capNegotiationId: negotiationId, status: 'negotiating', txHashes: {} };
  });

  payForOrder.mockReset().mockImplementation(async (ourOrderId: string) => {
    const prisma = (dbModule as unknown as { prisma: ReturnType<typeof import('../testing/fake-prisma.js').createFakePrisma> }).prisma;
    await prisma.order.update({ where: { id: ourOrderId }, data: { status: 'paid', payTxHash: '0xpay' } });
    return { ourOrderId, status: 'paid', txHashes: { pay: '0xpay' } };
  });

  fetchDelivery.mockReset();
});

describe('triggerMandate', () => {
  it('hires every allowed capability that has an allowlisted provider, then safe-stops because one required capability has none', async () => {
    seedMandate({ allowedCapabilities: ['security_assessment', 'repo_quality_assessment', 'release_readiness_review'] });
    seedAllowlist('security_assessment', 'svc_sec');
    seedAllowlist('repo_quality_assessment', 'svc_quality');
    // no allowlisted provider for release_readiness_review

    await triggerMandate('mandate_1');

    expect(hireProvider).toHaveBeenCalledTimes(2);
    expect(fakeDb.orders).toHaveLength(2);
    expect(theMandate().state).toBe('SAFE_STOP');

    const skipEntry = fakeDb.receiptEntries.find(
      (r) => r.reasonCode === 'DENY_SERVICE_NOT_ALLOWLISTED' && (r.payloadJson as { capability: string }).capability === 'release_readiness_review',
    );
    expect(skipEntry).toBeTruthy();

    const outcomeEntry = fakeDb.receiptEntries.find((r) => r.entryType === 'OUTCOME' && r.reasonCode === 'DENY_SERVICE_NOT_ALLOWLISTED');
    expect(outcomeEntry).toBeTruthy();
  });

  it('safe-stops without hiring when the per-order cap is exceeded', async () => {
    seedMandate({ allowedCapabilities: ['security_assessment'], perOrderCapUsdc: '0.01' });
    seedAllowlist('security_assessment', 'svc_sec', '5.00');

    await triggerMandate('mandate_1');

    expect(hireProvider).not.toHaveBeenCalled();
    expect(fakeDb.orders).toHaveLength(0);
    expect(theMandate().state).toBe('SAFE_STOP');
    const decision = fakeDb.receiptEntries.find((r) => r.reasonCode === 'DENY_PER_ORDER_CAP_EXCEEDED');
    expect(decision).toBeTruthy();
  });
});

describe('full lifecycle', () => {
  const SUBS = ['security_assessment', 'repo_quality_assessment', 'release_readiness_review'];
  const DOWNSTREAM = ['preview_deployment', 'launch_content_package'];

  function seedHappyPath() {
    seedMandate({ allowedCapabilities: [...SUBS, ...DOWNSTREAM], minPassingVerdicts: 3 });
    for (const cap of SUBS) seedAllowlist(cap, `svc_${cap}`);
    for (const cap of DOWNSTREAM) seedAllowlist(cap, `svc_${cap}`);
  }

  it('regression: reaches COMPLETE via VALIDATING_DELIVERY -> ACCEPTANCE_EVALUATION -> DOWNSTREAM_PROCUREMENT without an illegal state transition', async () => {
    seedHappyPath();
    await triggerMandate('mandate_1');
    expect(fakeDb.orders).toHaveLength(3);

    for (const cap of SUBS) {
      await runOrderToCompletion(cap, passingDelivery(cap));
    }

    // outcome gate must have passed and downstream capabilities hired
    expect(theMandate().state).toBe('DOWNSTREAM_PROCUREMENT');
    expect(fakeDb.orders).toHaveLength(5);

    for (const cap of DOWNSTREAM) {
      await runOrderToCompletion(cap, passingDelivery(cap));
    }

    expect(theMandate().state).toBe('COMPLETE');
    const outcome = fakeDb.receiptEntries.find((r) => r.reasonCode === 'OUTCOME_PASS' && (r.payloadJson as { detail?: string }).detail === 'mandate completed successfully');
    expect(outcome).toBeTruthy();
  });

  it('increments spentUsdc and writes a PAYMENT receipt once an order is created and paid', async () => {
    seedHappyPath();
    await triggerMandate('mandate_1');
    const order = fakeDb.orders[0];
    if (!order) throw new Error('no order created');
    const capOrderId = `cap_order_${order.id}`;

    await handleOutboundOrderCreated(capOrderId, order.negotiationId ?? undefined);

    expect(payForOrder).toHaveBeenCalledWith(order.id);
    expect(parseFloat(theMandate().spentUsdc)).toBeCloseTo(parseFloat(order.priceUsdc));
    const payment = fakeDb.receiptEntries.find((r) => r.entryType === 'PAYMENT' && r.refOrderId === order.id);
    expect(payment).toBeTruthy();
  });

  it('replaces a failing delivery with a different provider and still completes on the retry', async () => {
    // No downstream capabilities allowed here, so a full pass takes the mandate straight to COMPLETE.
    seedMandate({ allowedCapabilities: [...SUBS], minPassingVerdicts: 3, maxReplacementsPerCapability: 1 });
    for (const cap of SUBS) seedAllowlist(cap, `svc_${cap}_a`);
    seedAllowlist('security_assessment', 'svc_security_assessment_b', '2.00');

    await triggerMandate('mandate_1');
    expect(fakeDb.orders).toHaveLength(3);

    await runOrderToCompletion('security_assessment', failingDelivery('security_assessment'));
    // replacement should have been hired from the second allowlisted provider
    expect(fakeDb.orders).toHaveLength(4);
    const replacement = fakeDb.orders.find((o) => o.isReplacementFor);
    expect(replacement?.serviceId).toBe('svc_security_assessment_b');

    // Resolve the replacement's own delivery before the other capabilities land, so
    // acceptance evaluation never sees security_assessment as falsely "exhausted"
    // while its in-flight replacement hasn't reported back yet.
    await runOrderToCompletion('security_assessment', passingDelivery('security_assessment'));
    await runOrderToCompletion('repo_quality_assessment', passingDelivery('repo_quality_assessment'));
    await runOrderToCompletion('release_readiness_review', passingDelivery('release_readiness_review'));

    expect(theMandate().state).toBe('COMPLETE');
  });

  it('safe-stops with insufficient passing verdicts once replacements are exhausted', async () => {
    seedMandate({ allowedCapabilities: [...SUBS], minPassingVerdicts: 3, maxReplacementsPerCapability: 0 });
    for (const cap of SUBS) seedAllowlist(cap, `svc_${cap}`);

    await triggerMandate('mandate_1');
    await runOrderToCompletion('security_assessment', failingDelivery('security_assessment'));
    await runOrderToCompletion('repo_quality_assessment', passingDelivery('repo_quality_assessment'));
    await runOrderToCompletion('release_readiness_review', passingDelivery('release_readiness_review'));

    expect(theMandate().state).toBe('SAFE_STOP');
    const outcome = fakeDb.receiptEntries.find((r) => r.reasonCode === 'OUTCOME_INSUFFICIENT_PASSING_VERDICTS');
    expect(outcome).toBeTruthy();
    // no replacement order was created since replacements are exhausted from the start
    expect(fakeDb.orders.filter((o) => o.isReplacementFor)).toHaveLength(0);
  });

  it('safe-stops on a critical finding even when the verdict itself is PASS', async () => {
    seedMandate({ allowedCapabilities: [...SUBS], minPassingVerdicts: 3, denyIfCriticalFinding: true });
    for (const cap of SUBS) seedAllowlist(cap, `svc_${cap}`);

    await triggerMandate('mandate_1');
    await runOrderToCompletion('security_assessment', criticalDelivery('security_assessment'));
    await runOrderToCompletion('repo_quality_assessment', passingDelivery('repo_quality_assessment'));
    await runOrderToCompletion('release_readiness_review', passingDelivery('release_readiness_review'));

    expect(theMandate().state).toBe('SAFE_STOP');
    const outcome = fakeDb.receiptEntries.find((r) => r.reasonCode === 'STOP_CRITICAL_FINDING_PRESENT');
    expect(outcome).toBeTruthy();
  });

  it('treats a rejected/expired order as a failed delivery and attempts replacement', async () => {
    seedMandate({ allowedCapabilities: [...SUBS], minPassingVerdicts: 3, maxReplacementsPerCapability: 1 });
    for (const cap of SUBS) seedAllowlist(cap, `svc_${cap}_a`);
    seedAllowlist('security_assessment', 'svc_security_assessment_b', '2.00');

    await triggerMandate('mandate_1');
    const failedOrder = fakeDb.orders.find((o) => o.capability === 'security_assessment')!;
    const capOrderId = `cap_order_${failedOrder.id}`;
    await handleOutboundOrderCreated(capOrderId, failedOrder.negotiationId ?? undefined);
    await handleOutboundOrderTerminalFailure(capOrderId, 'rejected');

    expect(fakeDb.orders.find((o) => o.id === failedOrder.id)?.status).toBe('rejected');
    const replacement = fakeDb.orders.find((o) => o.isReplacementFor === failedOrder.id);
    expect(replacement).toBeTruthy();
  });
});
