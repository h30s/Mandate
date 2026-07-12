import { prisma } from '../db/prisma.js';
import { evaluate, evaluateOutcomeGate, type DeliveryVerdict } from '../policy/engine.js';
import type { ProposedAction } from '../policy/rules.js';
import { appendReceiptEntry } from '../receipt/receipt-graph.js';
import { hireProvider, payForOrder, fetchDelivery, rejectOrder } from '../cap/adapter.js';
import { validateDelivery, isKnownCapability } from '../validation/schema-validator.js';
import { decideReplacement, countExistingReplacements, pickReplacementProvider } from '../validation/replacement-engine.js';
import { pickCheapestProvider } from '../config/provider-allowlist.js';
import { loadAllowlistForPolicyEngine } from '../config/provider-allowlist.js';
import { assertTransition, type MandateState } from './state-machine.js';
import { SUBCONTRACTED_CAPABILITIES, DOWNSTREAM_CAPABILITIES } from './capabilities.js';
import { deliverMandateReceipt } from '../provider/release-mandate-provider.js';

/**
 * Wires the whole PRD Section 7 lifecycle together: every state transition
 * here is driven by either a real CAP event (order created/paid/completed)
 * or a deterministic policy/outcome-gate decision — never by an LLM. Each
 * decision is written to the receipt graph BEFORE the action it authorizes,
 * so "policy gate approval" in a demo is a logged fact, not a narrated claim.
 */

async function loadMandateWithPolicy(mandateId: string) {
  return prisma.mandate.findUniqueOrThrow({ where: { id: mandateId }, include: { policyConfig: true } });
}

function toPolicyConfigInput(policyConfig: { totalBudgetUsdc: unknown; perOrderCapUsdc: unknown; contingencyUsdc: unknown; allowedCapabilities: string[]; maxReplacementsPerCapability: number; denyIfCriticalFinding: boolean; minPassingVerdicts: number; deadlineSeconds: number }) {
  return {
    totalBudgetUsdc: String(policyConfig.totalBudgetUsdc),
    perOrderCapUsdc: String(policyConfig.perOrderCapUsdc),
    contingencyUsdc: String(policyConfig.contingencyUsdc),
    allowedCapabilities: policyConfig.allowedCapabilities,
    maxReplacementsPerCapability: policyConfig.maxReplacementsPerCapability,
    denyIfCriticalFinding: policyConfig.denyIfCriticalFinding,
    minPassingVerdicts: policyConfig.minPassingVerdicts,
    deadlineSeconds: policyConfig.deadlineSeconds,
  };
}

async function replacementsUsedByCapability(mandateId: string): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  for (const capability of SUBCONTRACTED_CAPABILITIES) {
    result[capability] = await countExistingReplacements(mandateId, capability);
  }
  return result;
}

async function safeStop(mandateId: string, reasonCode: string, detail: string): Promise<void> {
  const mandate = await prisma.mandate.findUniqueOrThrow({ where: { id: mandateId } });
  assertTransition(mandate.state as MandateState, 'SAFE_STOP');
  await prisma.mandate.update({ where: { id: mandateId }, data: { state: 'SAFE_STOP' } });
  await appendReceiptEntry({ mandateId, entryType: 'OUTCOME', reasonCode, payload: { detail } });
  await maybeDeliverInboundReceipt(mandateId);
}

/** Idempotently advances mandate.state toward `to` — a no-op if already there, since parallel capability deliveries may race to make the same transition. */
async function advanceMandateState(mandateId: string, to: MandateState): Promise<void> {
  const mandate = await prisma.mandate.findUniqueOrThrow({ where: { id: mandateId } });
  if ((mandate.state as MandateState) === to) return;
  assertTransition(mandate.state as MandateState, to);
  await prisma.mandate.update({ where: { id: mandateId }, data: { state: to } });
}

async function maybeDeliverInboundReceipt(mandateId: string): Promise<void> {
  const inbound = await prisma.order.findFirst({ where: { mandateId, direction: 'inbound' } });
  if (inbound) await deliverMandateReceipt(mandateId);
}

/** Entry point: called once the trigger webhook flips a mandate ARMED -> TRIGGERED. */
export async function triggerMandate(mandateId: string): Promise<void> {
  const mandate = await loadMandateWithPolicy(mandateId);
  assertTransition(mandate.state as MandateState, 'PROCUREMENT_IN_PROGRESS');
  await prisma.mandate.update({ where: { id: mandateId }, data: { state: 'PROCUREMENT_IN_PROGRESS' } });

  const policyConfigInput = toPolicyConfigInput(mandate.policyConfig);
  const allowlist = await loadAllowlistForPolicyEngine();
  const now = new Date().toISOString();

  const capabilitiesToHire = SUBCONTRACTED_CAPABILITIES.filter((c) => policyConfigInput.allowedCapabilities.includes(c));

  const unfulfilled: string[] = [];
  for (const capability of capabilitiesToHire) {
    const candidate = await pickCheapestProvider(capability);
    if (!candidate) {
      unfulfilled.push(capability);
      await appendReceiptEntry({
        mandateId,
        entryType: 'DECISION',
        reasonCode: 'DENY_SERVICE_NOT_ALLOWLISTED',
        payload: { capability, detail: 'no active allowlisted provider found for this capability' },
      });
      continue;
    }
    await hireForCapability(mandateId, capability, candidate, policyConfigInput, allowlist, now, undefined);
  }

  await safeStopIfUnfulfilled(mandateId, unfulfilled);
}

/** A required capability with no allowlisted provider can never be hired — this is a terminal outcome, not a transient stall, so surface it as a real SAFE_STOP rather than leaving the mandate parked mid-procurement. No-ops if some other decision already moved the mandate off the in-flight state. */
async function safeStopIfUnfulfilled(mandateId: string, unfulfilledCapabilities: string[]): Promise<void> {
  if (unfulfilledCapabilities.length === 0) return;
  const current = await prisma.mandate.findUniqueOrThrow({ where: { id: mandateId } });
  if (current.state !== 'PROCUREMENT_IN_PROGRESS' && current.state !== 'DOWNSTREAM_PROCUREMENT') return;
  await safeStop(
    mandateId,
    'DENY_SERVICE_NOT_ALLOWLISTED',
    `no allowlisted provider found for: ${unfulfilledCapabilities.join(', ')}`,
  );
}

async function hireForCapability(
  mandateId: string,
  capability: string,
  candidate: { serviceId: string; agentName: string; priceUsdc: string },
  policyConfigInput: ReturnType<typeof toPolicyConfigInput>,
  allowlist: Awaited<ReturnType<typeof loadAllowlistForPolicyEngine>>,
  now: string,
  isReplacementFor: string | undefined,
): Promise<void> {
  const mandate = await prisma.mandate.findUniqueOrThrow({ where: { id: mandateId } });
  const replacementsUsed = await replacementsUsedByCapability(mandateId);

  const proposedAction: ProposedAction = {
    kind: isReplacementFor ? 'REPLACE' : 'HIRE',
    capability,
    serviceId: candidate.serviceId,
    priceUsdc: candidate.priceUsdc,
  };

  const decision = evaluate({
    policyConfig: policyConfigInput,
    mandateState: {
      state: mandate.state,
      spentUsdc: String(mandate.spentUsdc),
      armedAt: mandate.armedAt ? mandate.armedAt.toISOString() : now,
      replacementsUsed,
    },
    allowlist,
    proposedAction,
    now,
  });

  await appendReceiptEntry({
    mandateId,
    entryType: 'DECISION',
    reasonCode: decision.reasonCode,
    payload: { capability, serviceId: candidate.serviceId, priceUsdc: candidate.priceUsdc, detail: decision.detail },
  });

  if (!decision.allow) {
    await safeStop(mandateId, decision.reasonCode, decision.detail);
    return;
  }

  const idempotencyKey = `${mandateId}:${capability}:${isReplacementFor ?? 'initial'}`;
  const order = await prisma.order.upsert({
    where: { idempotencyKey },
    create: {
      mandateId,
      capability,
      direction: 'outbound',
      serviceId: candidate.serviceId,
      status: 'creating',
      priceUsdc: candidate.priceUsdc,
      isReplacementFor,
      idempotencyKey,
    },
    update: {},
  });

  const result = await hireProvider({ ourOrderId: order.id, serviceId: candidate.serviceId, fundAmountUsdc: candidate.priceUsdc });
  await appendReceiptEntry({
    mandateId,
    entryType: 'ORDER',
    refOrderId: order.id,
    payload: { capability, serviceId: candidate.serviceId, status: result.status, error: result.error },
  });
}

/** Requester-side: an outbound negotiation was accepted and CAP created the order — pay it now. */
export async function handleOutboundOrderCreated(capOrderId: string, negotiationId?: string): Promise<void> {
  let order = await prisma.order.findUnique({ where: { orderId: capOrderId } });
  if (!order && negotiationId) {
    const byNegotiation = await prisma.order.findUnique({ where: { negotiationId } });
    if (byNegotiation && byNegotiation.direction === 'outbound' && !byNegotiation.orderId) {
      order = await prisma.order.update({ where: { id: byNegotiation.id }, data: { orderId: capOrderId } });
    }
  }
  if (!order || order.direction !== 'outbound') return;

  const result = await payForOrder(order.id);
  await appendReceiptEntry({
    mandateId: order.mandateId,
    entryType: 'PAYMENT',
    reasonCode: result.status === 'failed' ? undefined : 'ALLOW_WITHIN_BUDGET',
    refOrderId: order.id,
    payload: { capability: order.capability, status: result.status, error: result.error },
  });

  if (result.status !== 'failed') {
    await prisma.mandate.update({
      where: { id: order.mandateId },
      data: { spentUsdc: { increment: order.priceUsdc } },
    });
  }
}

/** Requester-side: an outbound order was delivered — fetch, schema-validate, and decide pass/fail/replace. */
export async function handleOutboundOrderCompleted(orderId: string): Promise<void> {
  const order = await prisma.order.findUnique({ where: { orderId }, include: { mandate: { include: { policyConfig: true } } } });
  if (!order || order.direction !== 'outbound') return;

  const delivered = await fetchDelivery(order.id);
  if (!delivered) return;

  await prisma.order.update({ where: { id: order.id }, data: { status: 'completed' } });

  const schemaResult = isKnownCapability(order.capability)
    ? validateDelivery(order.capability, delivered.content)
    : { valid: true, capability: order.capability, errors: [] };

  const content = delivered.content as { verdict?: string; findings?: { severity?: string }[] } | undefined;
  const criticalFindingPresent = Boolean(content?.findings?.some((f) => f.severity === 'critical'));
  const validationOutcome = schemaResult.valid && content?.verdict !== 'FAIL' ? 'PASS' : 'FAIL';
  const schemaValidationResult = { ...schemaResult, criticalFindingPresent };

  await prisma.delivery.upsert({
    where: { orderId: order.id },
    create: {
      orderId: order.id,
      deliveryId: delivered.capDeliveryId,
      deliverableType: delivered.deliverableType,
      deliverableSchema: delivered.deliverableType === 'schema' ? (delivered.content as object) : undefined,
      deliverableText: delivered.deliverableType === 'text' ? String(delivered.content) : undefined,
      contentHash: delivered.contentHash,
      capStatus: delivered.capStatus,
      schemaValidationResult: schemaValidationResult as unknown as object,
      validationOutcome,
      submittedAt: new Date(),
      verifiedAt: new Date(),
    },
    update: {
      capStatus: delivered.capStatus,
      schemaValidationResult: schemaValidationResult as unknown as object,
      validationOutcome,
      verifiedAt: new Date(),
    },
  });

  await appendReceiptEntry({
    mandateId: order.mandateId,
    entryType: 'DELIVERY',
    refOrderId: order.id,
    payload: { capability: order.capability, validationOutcome, schemaValid: schemaResult.valid, criticalFindingPresent, errors: schemaResult.errors },
  });

  const isSubcontracted = (SUBCONTRACTED_CAPABILITIES as readonly string[]).includes(order.capability);
  if (!isSubcontracted) {
    // Downstream deliverables (preview deploy, launch content) aren't subject
    // to the replacement engine — a failure there just surfaces in the
    // receipt graph as-is, since PRD scope only requires replace-on-failure
    // for the three subcontracted assessment capabilities.
    await checkCompletion(order.mandateId);
    return;
  }

  await advanceMandateState(order.mandateId, 'VALIDATING_DELIVERY');

  if (validationOutcome === 'FAIL') {
    await attemptReplacement(order.mandateId, order.capability, order.id);
  }

  await maybeEvaluateAcceptance(order.mandateId);
}

async function attemptReplacement(mandateId: string, capability: string, failedOrderId: string): Promise<void> {
  const mandate = await loadMandateWithPolicy(mandateId);
  const existingReplacementCount = await countExistingReplacements(mandateId, capability);
  const decision = decideReplacement({
    capability,
    existingReplacementCount,
    maxReplacementsPerCapability: mandate.policyConfig.maxReplacementsPerCapability,
  });

  await appendReceiptEntry({
    mandateId,
    entryType: 'REPLACEMENT',
    reasonCode: decision.allowed ? undefined : decision.reasonCode,
    refOrderId: failedOrderId,
    payload: { capability, allowed: decision.allowed },
  });

  if (!decision.allowed) return;

  const replacement = await pickReplacementProvider(mandateId, capability);
  if (!replacement) {
    await appendReceiptEntry({
      mandateId,
      entryType: 'REPLACEMENT',
      payload: { capability, allowed: false, detail: 'no untried allowlisted provider remains for this capability' },
    });
    return;
  }

  await advanceMandateState(mandateId, 'REPLACING_PROVIDER');
  const policyConfigInput = toPolicyConfigInput(mandate.policyConfig);
  const allowlist = await loadAllowlistForPolicyEngine();
  await hireForCapability(mandateId, capability, replacement, policyConfigInput, allowlist, new Date().toISOString(), failedOrderId);
  await advanceMandateState(mandateId, 'VALIDATING_DELIVERY');
}

/** Once every subcontracted capability has a terminal delivery outcome, runs the deterministic outcome gate. */
async function maybeEvaluateAcceptance(mandateId: string): Promise<void> {
  const mandate = await loadMandateWithPolicy(mandateId);
  const requiredCapabilities = SUBCONTRACTED_CAPABILITIES.filter((c) => mandate.policyConfig.allowedCapabilities.includes(c));

  const deliveries = await prisma.delivery.findMany({
    where: { order: { mandateId, capability: { in: [...requiredCapabilities] } } },
    include: { order: true },
  });

  for (const capability of requiredCapabilities) {
    const outcomesForCapability = deliveries.filter((d) => d.order.capability === capability);
    if (outcomesForCapability.some((d) => d.validationOutcome === 'PASS')) continue; // resolved: this capability is done

    // Not yet passing — only treat as resolved (failed) once every order ever
    // placed for this capability has reached a terminal status. This must be
    // order-count-based, not just "replacements exhausted": a replacement
    // order can be in flight (hired but not yet delivered) for a capability
    // whose replacement *budget* is otherwise exhausted, and evaluating the
    // gate before that in-flight delivery reports back would prematurely
    // safe-stop a mandate that's still waiting on a real answer.
    const ordersForCapability = await prisma.order.count({ where: { mandateId, capability, direction: 'outbound' } });
    const terminalOrdersForCapability = await prisma.order.count({
      where: { mandateId, capability, direction: 'outbound', status: { in: ['completed', 'rejected', 'expired', 'create_failed', 'pay_failed', 'deliver_failed'] } },
    });
    if (ordersForCapability === 0 || terminalOrdersForCapability < ordersForCapability) return; // still awaiting a hire or a delivery/terminal outcome
  }

  const verdicts: DeliveryVerdict[] = deliveries.map((d) => ({
    capability: d.order.capability,
    validationOutcome: d.validationOutcome as DeliveryVerdict['validationOutcome'],
    criticalFindingPresent: Boolean((d.schemaValidationResult as { criticalFindingPresent?: boolean } | null)?.criticalFindingPresent),
  }));

  const gateDecision = evaluateOutcomeGate({
    deliveries: verdicts,
    requiredCapabilities: [...requiredCapabilities],
    minPassingVerdicts: mandate.policyConfig.minPassingVerdicts,
    denyIfCriticalFinding: mandate.policyConfig.denyIfCriticalFinding,
  });

  await appendReceiptEntry({
    mandateId,
    entryType: 'OUTCOME',
    reasonCode: gateDecision.reasonCode,
    payload: { detail: gateDecision.detail, blockingCapability: gateDecision.blockingCapability },
  });

  if (!gateDecision.pass) {
    await safeStop(mandateId, gateDecision.reasonCode, gateDecision.detail);
    return;
  }

  assertTransition(mandate.state as MandateState, 'ACCEPTANCE_EVALUATION');
  await prisma.mandate.update({ where: { id: mandateId }, data: { state: 'ACCEPTANCE_EVALUATION' } });
  await hireDownstream(mandateId);
}

async function hireDownstream(mandateId: string): Promise<void> {
  const mandate = await loadMandateWithPolicy(mandateId);
  assertTransition(mandate.state as MandateState, 'DOWNSTREAM_PROCUREMENT');
  await prisma.mandate.update({ where: { id: mandateId }, data: { state: 'DOWNSTREAM_PROCUREMENT' } });

  const policyConfigInput = toPolicyConfigInput(mandate.policyConfig);
  const allowlist = await loadAllowlistForPolicyEngine();
  const now = new Date().toISOString();
  const capabilitiesToHire = DOWNSTREAM_CAPABILITIES.filter((c) => policyConfigInput.allowedCapabilities.includes(c));

  if (capabilitiesToHire.length === 0) {
    await completeMandate(mandateId);
    return;
  }

  const unfulfilled: string[] = [];
  for (const capability of capabilitiesToHire) {
    const candidate = await pickCheapestProvider(capability);
    if (!candidate) {
      unfulfilled.push(capability);
      await appendReceiptEntry({
        mandateId,
        entryType: 'DECISION',
        reasonCode: 'DENY_SERVICE_NOT_ALLOWLISTED',
        payload: { capability, detail: 'no active allowlisted provider found for this downstream capability' },
      });
      continue;
    }
    await hireForCapability(mandateId, capability, candidate, policyConfigInput, allowlist, now, undefined);
  }

  await safeStopIfUnfulfilled(mandateId, unfulfilled);
}

/** Called once every order for the mandate has reached a terminal CAP status. */
export async function checkCompletion(mandateId: string): Promise<void> {
  const openOrders = await prisma.order.count({
    where: { mandateId, status: { notIn: ['completed', 'rejected', 'expired', 'create_failed', 'pay_failed', 'deliver_failed'] } },
  });
  if (openOrders > 0) return;

  const mandate = await prisma.mandate.findUnique({ where: { id: mandateId } });
  if (!mandate || mandate.state !== 'DOWNSTREAM_PROCUREMENT') return;
  await completeMandate(mandateId);
}

async function completeMandate(mandateId: string): Promise<void> {
  const mandate = await prisma.mandate.findUniqueOrThrow({ where: { id: mandateId } });
  assertTransition(mandate.state as MandateState, 'COMPLETE');
  await prisma.mandate.update({ where: { id: mandateId }, data: { state: 'COMPLETE' } });
  await appendReceiptEntry({ mandateId, entryType: 'OUTCOME', reasonCode: 'OUTCOME_PASS', payload: { detail: 'mandate completed successfully' } });
  await maybeDeliverInboundReceipt(mandateId);
}

/** Requester-side: an outbound order was rejected or expired mid-flight — treat as a failed delivery for replacement purposes. */
export async function handleOutboundOrderTerminalFailure(orderId: string, terminalStatus: 'rejected' | 'expired' = 'rejected'): Promise<void> {
  const order = await prisma.order.findUnique({ where: { orderId } });
  if (!order || order.direction !== 'outbound') return;
  await prisma.order.update({ where: { id: order.id }, data: { status: terminalStatus } });
  await appendReceiptEntry({
    mandateId: order.mandateId,
    entryType: 'DELIVERY',
    refOrderId: order.id,
    payload: { capability: order.capability, validationOutcome: 'FAIL', detail: 'order rejected or expired before delivery' },
  });

  const isSubcontracted = (SUBCONTRACTED_CAPABILITIES as readonly string[]).includes(order.capability);
  if (!isSubcontracted) {
    await checkCompletion(order.mandateId);
    return;
  }

  await advanceMandateState(order.mandateId, 'VALIDATING_DELIVERY');
  await attemptReplacement(order.mandateId, order.capability, order.id);
  await maybeEvaluateAcceptance(order.mandateId);
}

export { rejectOrder };
