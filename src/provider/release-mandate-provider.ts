import { prisma } from '../db/prisma.js';
import { acceptInboundNegotiation, deliverInboundOrder } from '../cap/adapter.js';
import { appendReceiptEntry, exportReceiptGraph, toWireReceiptGraph } from '../receipt/receipt-graph.js';
import { assertTransition, type MandateState } from '../mandate/state-machine.js';
import type { EventHandlers, RawCapEvent } from '../cap/types.js';

/**
 * Mandate's own listing name on the CROO Agent Store — set once the
 * "+ Add Service" dashboard wizard has actually issued a serviceId
 * (PRD Section 5's Mandate-as-a-Provider interface, `release_mandate.v1`).
 * This is what turns Mandate into an inbound-demand generator, not just an
 * outbound spender — a genuine hireable service, satisfying the hackathon's
 * "buyer wallet" adoption metric when real, independent parties pay for it.
 */
export const MANDATE_SERVICE_NAME = 'release_mandate.v1';

/** What a requester must supply to instantiate a mandate execution through us. */
export interface InboundMandateRequest {
  repoOwner: string;
  repoName: string;
  totalBudgetUsdc: string;
  perOrderCapUsdc: string;
  contingencyUsdc: string;
  deadlineSeconds: number;
}

function parseInboundRequest(requirementsJson: string): InboundMandateRequest | null {
  try {
    const parsed = JSON.parse(requirementsJson);
    if (
      typeof parsed.repoOwner === 'string' &&
      typeof parsed.repoName === 'string' &&
      typeof parsed.totalBudgetUsdc === 'string' &&
      typeof parsed.perOrderCapUsdc === 'string' &&
      typeof parsed.contingencyUsdc === 'string' &&
      typeof parsed.deadlineSeconds === 'number'
    ) {
      return parsed as InboundMandateRequest;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Event handlers for Mandate's provider (inbound-hire) side. Wire these into
 * startEventLoop() alongside the requester-side handlers used for hiring
 * Mandate's own subcontractors — a single WebSocket connection carries both
 * directions of traffic.
 */
export function buildInboundProviderHandlers(defaultPolicyConfigId: string): Partial<EventHandlers> {
  return {
    async onNegotiationCreated(event: RawCapEvent) {
      if (!event.serviceId || !event.negotiationId) return;

      // Only react to negotiations against our own listing — everything else
      // on this socket belongs to the requester side (hiring subcontractors).
      const existingMandateService = await isOurService(event.serviceId);
      if (!existingMandateService) return;

      const request = parseInboundRequest(event.raw.requirements as string);
      if (!request) {
        // Malformed request from a would-be buyer — fail closed, do not accept.
        return;
      }

      // Fixed defaults (capabilities + acceptance thresholds) come from the
      // pre-seeded default PolicyConfig row, never from the buyer — checked
      // BEFORE accepting the negotiation so a misconfigured deployment never
      // accepts a real on-chain negotiation with nowhere to put the mandate.
      const defaultPolicyConfig = await prisma.policyConfig.findUnique({ where: { id: defaultPolicyConfigId } });
      if (!defaultPolicyConfig) return;

      const acceptResult = await acceptInboundNegotiation(event.negotiationId);
      if (acceptResult.status === 'failed') return;

      // Every inbound hire gets its own PolicyConfig scoped to the buyer's
      // requested budget/deadline — the fixed capability set and acceptance
      // thresholds are never buyer-configurable, only copied from the default.
      const policyConfig = await prisma.policyConfig.create({
        data: {
          name: `Inbound: ${request.repoOwner}/${request.repoName}`,
          totalBudgetUsdc: request.totalBudgetUsdc,
          perOrderCapUsdc: request.perOrderCapUsdc,
          contingencyUsdc: request.contingencyUsdc,
          deadlineSeconds: request.deadlineSeconds,
          allowedCapabilities: defaultPolicyConfig.allowedCapabilities,
          maxReplacementsPerCapability: defaultPolicyConfig.maxReplacementsPerCapability,
          denyIfCriticalFinding: defaultPolicyConfig.denyIfCriticalFinding,
          minPassingVerdicts: defaultPolicyConfig.minPassingVerdicts,
        },
      });

      const mandate = await prisma.mandate.create({
        data: {
          name: `Inbound: ${request.repoOwner}/${request.repoName}`,
          repoOwner: request.repoOwner,
          repoName: request.repoName,
          state: 'VALIDATING',
          totalBudgetUsdc: request.totalBudgetUsdc,
          perOrderCapUsdc: request.perOrderCapUsdc,
          contingencyUsdc: request.contingencyUsdc,
          acceptancePolicyJson: { minPassingVerdicts: defaultPolicyConfig.minPassingVerdicts, denyIfCriticalFinding: defaultPolicyConfig.denyIfCriticalFinding },
          confirmationSentence: `Hired via CAP to watch ${request.repoOwner}/${request.repoName} for a release and run the standard Mandate release-readiness workflow, with a buyer-specified budget of ${request.totalBudgetUsdc} USDC (cap ${request.perOrderCapUsdc} USDC/order, ${request.contingencyUsdc} USDC contingency, ${request.deadlineSeconds}s deadline).`,
          policyConfigId: policyConfig.id,
        },
      });

      await prisma.order.create({
        data: {
          mandateId: mandate.id,
          capability: 'release_mandate_execution',
          direction: 'inbound',
          negotiationId: event.negotiationId,
          orderId: acceptResult.capOrderId,
          serviceId: event.serviceId,
          providerAgentId: event.providerAgentId,
          status: acceptResult.status,
          priceUsdc: '0', // price is set by the service listing itself, not negotiated per-order
          idempotencyKey: `inbound-${event.negotiationId}`,
        },
      });

      await appendReceiptEntry({
        mandateId: mandate.id,
        entryType: 'ORDER',
        payload: {
          direction: 'inbound',
          negotiationId: event.negotiationId,
          requestedRepo: `${request.repoOwner}/${request.repoName}`,
          perRequestPolicyConfigId: policyConfig.id,
          buyerRequestedBudget: {
            totalBudgetUsdc: request.totalBudgetUsdc,
            perOrderCapUsdc: request.perOrderCapUsdc,
            contingencyUsdc: request.contingencyUsdc,
            deadlineSeconds: request.deadlineSeconds,
          },
        },
      });
    },

    async onOrderPaid(event: RawCapEvent) {
      if (!event.orderId) return;
      const order = await prisma.order.findUnique({ where: { orderId: event.orderId }, include: { mandate: true } });
      if (!order || order.direction !== 'inbound') return;

      // Idempotent against CAP's at-least-once event delivery: a redelivered
      // paid event on an already-armed mandate is a no-op, not a crash.
      if (order.mandate.state === 'ARMED') return;
      assertTransition(order.mandate.state as MandateState, 'ARMED');

      await prisma.order.update({ where: { id: order.id }, data: { status: 'paid' } });
      await prisma.mandate.update({ where: { id: order.mandateId }, data: { state: 'ARMED', armedAt: new Date() } });
      await appendReceiptEntry({
        mandateId: order.mandateId,
        entryType: 'PAYMENT',
        reasonCode: 'ALLOW_WITHIN_BUDGET',
        refOrderId: order.id,
        payload: { direction: 'inbound', note: 'buyer payment received; mandate armed and now watching for the release trigger' },
      });
    },
  };
}

/**
 * Called by the orchestrator (src/mandate/orchestrator.ts) once an
 * inbound-hired mandate reaches a terminal state (COMPLETE or SAFE_STOP).
 * Delivers the full receipt graph back to whoever hired Mandate — this is
 * the "structured receipt back to the requester" outcome PRD Section 5
 * requires of the Mandate-as-a-Provider interface.
 */
export async function deliverMandateReceipt(mandateId: string): Promise<void> {
  const inboundOrder = await prisma.order.findFirst({ where: { mandateId, direction: 'inbound' } });
  if (!inboundOrder?.orderId) return;

  const receiptGraph = await exportReceiptGraph(mandateId);
  await deliverInboundOrder(inboundOrder.orderId, { type: 'schema', schema: toWireReceiptGraph(receiptGraph) });

  await appendReceiptEntry({
    mandateId,
    entryType: 'DELIVERY',
    payload: { direction: 'inbound', delivered: true, entryCount: receiptGraph.entries.length },
  });
}

async function isOurService(serviceId: string): Promise<boolean> {
  return serviceId === process.env.MANDATE_SERVICE_ID;
}
