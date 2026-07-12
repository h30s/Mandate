import { APIError, DeliverableType, isInvalidStatus, isNotFound } from '@croo-network/sdk';
import { prisma } from '../db/prisma.js';
import { getCapClient } from './client.js';
import type { FetchedDelivery, HireRequest, JobResult } from './types.js';

/**
 * The only module (besides client.ts) permitted to import @croo-network/sdk.
 * Every function here is idempotent against our own Order rows: each checks
 * current DB state before making a network call, so a retried call (e.g.
 * after a crash mid-request) never double-negotiates or double-pays.
 */

/** Requester side: kicks off a negotiation for an already-DB-persisted Order row. */
export async function hireProvider(req: HireRequest): Promise<JobResult> {
  const order = await prisma.order.findUniqueOrThrow({ where: { id: req.ourOrderId } });

  // Idempotency: if we already have a negotiationId for this order, don't re-negotiate.
  if (order.negotiationId) {
    return { ourOrderId: order.id, capNegotiationId: order.negotiationId, capOrderId: order.orderId ?? undefined, status: statusToJobStatus(order.status), txHashes: extractTxHashes(order) };
  }

  const client = getCapClient();
  try {
    const negotiation = await client.negotiateOrder({
      serviceId: req.serviceId,
      requirements: req.requirements ? JSON.stringify(req.requirements) : undefined,
      metadata: req.metadata ? JSON.stringify(req.metadata) : undefined,
      fundAmount: req.fundAmountUsdc,
    });

    await prisma.order.update({
      where: { id: req.ourOrderId },
      data: { negotiationId: negotiation.negotiationId, status: 'creating' },
    });

    return { ourOrderId: order.id, capNegotiationId: negotiation.negotiationId, status: 'negotiating', txHashes: {} };
  } catch (err) {
    return { ourOrderId: order.id, status: 'failed', txHashes: {}, error: toErrorShape(err) };
  }
}

/** Requester side: pays a CAP order once it has been created (post-acceptance). Idempotent on order status. */
export async function payForOrder(ourOrderId: string): Promise<JobResult> {
  const order = await prisma.order.findUniqueOrThrow({ where: { id: ourOrderId } });
  if (!order.orderId) {
    return { ourOrderId, status: 'failed', txHashes: {}, error: { code: 'NO_ORDER_ID', reason: 'order not yet created on-chain', message: 'cannot pay before negotiation is accepted' } };
  }
  // Idempotency: already paid or further along -> no-op.
  if (['paying', 'paid', 'delivering', 'completed'].includes(order.status)) {
    return { ourOrderId, capOrderId: order.orderId, status: statusToJobStatus(order.status), txHashes: extractTxHashes(order) };
  }

  const client = getCapClient();
  try {
    const result = await client.payOrder(order.orderId);
    await prisma.order.update({
      where: { id: ourOrderId },
      data: { status: result.order.status, payTxHash: result.txHash },
    });
    return { ourOrderId, capOrderId: order.orderId, status: statusToJobStatus(result.order.status), txHashes: { pay: result.txHash } };
  } catch (err) {
    return { ourOrderId, capOrderId: order.orderId, status: 'failed', txHashes: {}, error: toErrorShape(err) };
  }
}

/** Requester side: fetches and parses a delivered order's content. Returns null if no delivery exists yet. */
export async function fetchDelivery(ourOrderId: string): Promise<FetchedDelivery | null> {
  const order = await prisma.order.findUniqueOrThrow({ where: { id: ourOrderId } });
  if (!order.orderId) return null;

  const client = getCapClient();
  try {
    const delivery = await client.getDelivery(order.orderId);
    const isSchema = delivery.deliverableType === DeliverableType.Schema;
    let content: unknown = delivery.deliverableText;
    if (isSchema && delivery.deliverableSchema) {
      try {
        content = JSON.parse(delivery.deliverableSchema);
      } catch {
        content = delivery.deliverableSchema;
      }
    }
    return {
      deliverableType: isSchema ? 'schema' : 'text',
      content,
      contentHash: delivery.contentHash,
      capDeliveryId: delivery.deliveryId,
      capStatus: delivery.status,
    };
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

/** Requester side: rejects a delivered order (e.g. failed schema validation), triggering CAP's refund path. */
export async function rejectOrder(ourOrderId: string, reason: string): Promise<void> {
  const order = await prisma.order.findUniqueOrThrow({ where: { id: ourOrderId } });
  if (!order.orderId) return;
  const client = getCapClient();
  try {
    await client.rejectOrder(order.orderId, reason);
  } catch (err) {
    if (!isInvalidStatus(err)) throw err; // already terminal — fine, nothing to do
  }
  await prisma.order.update({ where: { id: ourOrderId }, data: { status: 'rejecting' } });
}

/** Provider side: accepts an inbound negotiation for Mandate's own release_mandate.v1 listing. */
export async function acceptInboundNegotiation(negotiationId: string): Promise<JobResult> {
  const client = getCapClient();
  try {
    const result = await client.acceptNegotiation(negotiationId);
    return {
      ourOrderId: '', // caller (provider listener) attaches this to its own local Order row
      capNegotiationId: negotiationId,
      capOrderId: result.order.orderId,
      status: statusToJobStatus(result.order.status),
      txHashes: extractTxHashes(result.order),
    };
  } catch (err) {
    return { ourOrderId: '', capNegotiationId: negotiationId, status: 'failed', txHashes: {}, error: toErrorShape(err) };
  }
}

/** Provider side: delivers Mandate's structured receipt back to whoever hired it. */
export async function deliverInboundOrder(capOrderId: string, deliverable: { type: 'text' | 'schema'; text?: string; schema?: unknown }): Promise<void> {
  const client = getCapClient();
  await client.deliverOrder(capOrderId, {
    deliverableType: deliverable.type === 'schema' ? DeliverableType.Schema : DeliverableType.Text,
    deliverableSchema: deliverable.schema ? JSON.stringify(deliverable.schema) : undefined,
    deliverableText: deliverable.text,
  });
}

// --- helpers ---------------------------------------------------------------

function statusToJobStatus(status: string): JobResult['status'] {
  switch (status) {
    case 'creating':
    case 'created':
      return 'created';
    case 'paying':
    case 'paid':
      return 'paid';
    case 'delivering':
      return 'delivering';
    case 'completed':
      return 'completed';
    case 'rejecting':
    case 'rejected':
      return 'rejected';
    case 'expired':
      return 'expired';
    default:
      return 'negotiating';
  }
}

function extractTxHashes(order: { createTxHash: string | null; payTxHash: string | null; deliverTxHash: string | null; rejectTxHash: string | null; clearTxHash: string | null }): JobResult['txHashes'] {
  return {
    create: order.createTxHash ?? undefined,
    pay: order.payTxHash ?? undefined,
    deliver: order.deliverTxHash ?? undefined,
    reject: order.rejectTxHash ?? undefined,
    clear: order.clearTxHash ?? undefined,
  };
}

function toErrorShape(err: unknown): JobResult['error'] {
  if (err instanceof APIError) {
    return { code: String(err.code), reason: err.reason, message: err.message };
  }
  return { code: 'UNKNOWN', reason: 'unexpected_error', message: err instanceof Error ? err.message : String(err) };
}
