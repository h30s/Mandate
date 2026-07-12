import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FakeDb } from '../testing/fake-prisma.js';

vi.mock('../db/prisma.js', async () => {
  const { createFakeDb, createFakePrisma } = await import('../testing/fake-prisma.js');
  const db = createFakeDb();
  const prisma = createFakePrisma(db);
  return { prisma, __fakeDb: db };
});

vi.mock('../cap/adapter.js', () => ({
  acceptInboundNegotiation: vi.fn(),
  deliverInboundOrder: vi.fn(),
}));

import * as dbModule from '../db/prisma.js';
import * as adapterModule from '../cap/adapter.js';
import { buildInboundProviderHandlers } from './release-mandate-provider.js';
import type { RawCapEvent } from '../cap/types.js';

const fakeDb = (dbModule as unknown as { __fakeDb: FakeDb }).__fakeDb;
const acceptInboundNegotiation = adapterModule.acceptInboundNegotiation as ReturnType<typeof vi.fn>;

const OUR_SERVICE_ID = 'svc_mandate_1';

function seedDefaultPolicyConfig() {
  const row = {
    id: 'policy_default',
    name: 'default',
    totalBudgetUsdc: '1000.00',
    perOrderCapUsdc: '500.00',
    contingencyUsdc: '50.00',
    maxReplacementsPerCapability: 2,
    allowedCapabilities: ['static_analysis', 'test_generation'],
    denyIfCriticalFinding: true,
    minPassingVerdicts: 3,
    deadlineSeconds: 999999,
    createdAt: new Date(0),
  };
  fakeDb.policyConfigs.push(row);
  return row;
}

function makeEvent(requirements: unknown, overrides: Partial<RawCapEvent> = {}): RawCapEvent {
  return {
    type: 'negotiation.created',
    negotiationId: 'neg_1',
    serviceId: OUR_SERVICE_ID,
    providerAgentId: 'agent_buyer',
    raw: { requirements: typeof requirements === 'string' ? requirements : JSON.stringify(requirements) },
    ...overrides,
  };
}

const VALID_REQUEST = {
  repoOwner: 'acme',
  repoName: 'api',
  totalBudgetUsdc: '25.00',
  perOrderCapUsdc: '10.00',
  contingencyUsdc: '2.00',
  deadlineSeconds: 3600,
};

beforeEach(() => {
  fakeDb.mandates.length = 0;
  fakeDb.policyConfigs.length = 0;
  fakeDb.orders.length = 0;
  fakeDb.deliveries.length = 0;
  fakeDb.receiptEntries.length = 0;
  fakeDb.allowlist.length = 0;
  acceptInboundNegotiation.mockReset();
  process.env.MANDATE_SERVICE_ID = OUR_SERVICE_ID;
});

describe('buildInboundProviderHandlers', () => {
  it('creates a per-request PolicyConfig from the buyer budget, with capabilities/thresholds copied from the default', async () => {
    const defaultPolicy = seedDefaultPolicyConfig();
    acceptInboundNegotiation.mockResolvedValue({
      ourOrderId: '',
      capNegotiationId: 'neg_1',
      capOrderId: 'order_1',
      status: 'created',
      txHashes: {},
    });

    const handlers = buildInboundProviderHandlers(defaultPolicy.id);
    await handlers.onNegotiationCreated!(makeEvent(VALID_REQUEST));

    expect(acceptInboundNegotiation).toHaveBeenCalledWith('neg_1');
    expect(fakeDb.policyConfigs).toHaveLength(2);
    const newPolicy = fakeDb.policyConfigs.find((p) => p.id !== defaultPolicy.id)!;
    expect(newPolicy.totalBudgetUsdc).toBe(VALID_REQUEST.totalBudgetUsdc);
    expect(newPolicy.perOrderCapUsdc).toBe(VALID_REQUEST.perOrderCapUsdc);
    expect(newPolicy.contingencyUsdc).toBe(VALID_REQUEST.contingencyUsdc);
    expect(newPolicy.deadlineSeconds).toBe(VALID_REQUEST.deadlineSeconds);
    expect(newPolicy.allowedCapabilities).toEqual(defaultPolicy.allowedCapabilities);
    expect(newPolicy.maxReplacementsPerCapability).toBe(defaultPolicy.maxReplacementsPerCapability);
    expect(newPolicy.denyIfCriticalFinding).toBe(defaultPolicy.denyIfCriticalFinding);
    expect(newPolicy.minPassingVerdicts).toBe(defaultPolicy.minPassingVerdicts);

    expect(fakeDb.mandates).toHaveLength(1);
    expect(fakeDb.mandates[0]!.policyConfigId).toBe(newPolicy.id);

    expect(fakeDb.orders).toHaveLength(1);

    const receipt = fakeDb.receiptEntries[0]!;
    const payload = receipt.payloadJson as Record<string, unknown>;
    expect(payload.perRequestPolicyConfigId).toBe(newPolicy.id);
    expect(payload.buyerRequestedBudget).toMatchObject({
      totalBudgetUsdc: VALID_REQUEST.totalBudgetUsdc,
      perOrderCapUsdc: VALID_REQUEST.perOrderCapUsdc,
    });
  });

  it('ignores malformed requirements — no rows created, no acceptance', async () => {
    const defaultPolicy = seedDefaultPolicyConfig();
    const handlers = buildInboundProviderHandlers(defaultPolicy.id);

    await handlers.onNegotiationCreated!(makeEvent('not valid json'));

    expect(acceptInboundNegotiation).not.toHaveBeenCalled();
    expect(fakeDb.mandates).toHaveLength(0);
    expect(fakeDb.policyConfigs).toHaveLength(1);
    expect(fakeDb.orders).toHaveLength(0);
  });

  it('returns early when the default PolicyConfig is missing — never accepts the negotiation', async () => {
    const handlers = buildInboundProviderHandlers('nonexistent_policy_id');

    await handlers.onNegotiationCreated!(makeEvent(VALID_REQUEST));

    expect(acceptInboundNegotiation).not.toHaveBeenCalled();
    expect(fakeDb.mandates).toHaveLength(0);
    expect(fakeDb.orders).toHaveLength(0);
  });

  it('ignores events for a different serviceId entirely', async () => {
    const defaultPolicy = seedDefaultPolicyConfig();
    const handlers = buildInboundProviderHandlers(defaultPolicy.id);

    await handlers.onNegotiationCreated!(makeEvent(VALID_REQUEST, { serviceId: 'svc_someone_else' }));

    expect(acceptInboundNegotiation).not.toHaveBeenCalled();
    expect(fakeDb.mandates).toHaveLength(0);
    expect(fakeDb.policyConfigs).toHaveLength(1);
  });

  it('arms a VALIDATING mandate once its inbound order is paid, without throwing an illegal-transition error', async () => {
    const defaultPolicy = seedDefaultPolicyConfig();
    const handlers = buildInboundProviderHandlers(defaultPolicy.id);

    fakeDb.mandates.push({
      id: 'mandate_1',
      name: 'Inbound: acme/api',
      repoOwner: 'acme',
      repoName: 'api',
      state: 'VALIDATING',
      totalBudgetUsdc: '25.00',
      perOrderCapUsdc: '10.00',
      contingencyUsdc: '2.00',
      spentUsdc: '0',
      armedAt: null,
      acceptancePolicyJson: {},
      confirmationSentence: '',
      policyConfigId: defaultPolicy.id,
      createdAt: new Date(0),
      updatedAt: new Date(0),
    });
    fakeDb.orders.push({
      id: 'order_1',
      mandateId: 'mandate_1',
      capability: 'release_mandate_execution',
      direction: 'inbound',
      negotiationId: 'neg_1',
      orderId: 'cap_order_1',
      serviceId: OUR_SERVICE_ID,
      providerAgentId: 'agent_buyer',
      status: 'created',
      priceUsdc: '0',
      isReplacementFor: null,
      createTxHash: null,
      payTxHash: null,
      deliverTxHash: null,
      rejectTxHash: null,
      clearTxHash: null,
      idempotencyKey: 'inbound-neg_1',
      createdAt: new Date(0),
      updatedAt: new Date(0),
    });

    await handlers.onOrderPaid!(makeEvent(VALID_REQUEST, { orderId: 'cap_order_1' }));

    const mandate = fakeDb.mandates.find((m) => m.id === 'mandate_1')!;
    expect(mandate.state).toBe('ARMED');
    expect(mandate.armedAt).not.toBeNull();
    expect(fakeDb.orders.find((o) => o.id === 'order_1')!.status).toBe('paid');
    expect(fakeDb.receiptEntries.some((r) => r.entryType === 'PAYMENT' && r.mandateId === 'mandate_1')).toBe(true);

    // Redelivered event on an already-armed mandate must be a no-op, not throw.
    await expect(handlers.onOrderPaid!(makeEvent(VALID_REQUEST, { orderId: 'cap_order_1' }))).resolves.toBeUndefined();
  });
});
