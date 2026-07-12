import { EventType, type Event as CapEvent } from '@croo-network/sdk';
import { prisma } from '../db/prisma.js';
import { getCapClient } from './client.js';
import type { EventHandlers, RawCapEvent } from './types.js';

const NON_TERMINAL_ORDER_STATUSES = ['creating', 'created', 'paying', 'paid', 'delivering'];

function toRawEvent(e: CapEvent): RawCapEvent {
  return {
    type: e.type,
    negotiationId: e.negotiation_id,
    orderId: e.order_id,
    requesterAgentId: e.requester_agent_id,
    providerAgentId: e.provider_agent_id,
    serviceId: e.service_id,
    status: e.status,
    reason: e.reason,
    raw: e.raw,
  };
}

/**
 * Subscribes to the CAP WebSocket and dispatches to the given handlers.
 * The SDK's connectWebSocket() already provides auto-reconnect (1s->30s
 * backoff) and heartbeat, but gives no documented guarantee that events
 * are replayed after a reconnect gap — so this alone is not sufficient for
 * correctness; reconcileAfterReconnect() must run on a timer alongside it.
 */
export async function startEventLoop(handlers: EventHandlers): Promise<{ stop: () => void }> {
  const client = getCapClient();
  const stream = await client.connectWebSocket();

  stream.onAny(async (event) => {
    const raw = toRawEvent(event);
    try {
      switch (event.type) {
        case EventType.NegotiationCreated:
          await handlers.onNegotiationCreated?.(raw);
          break;
        case EventType.NegotiationRejected:
          await handlers.onNegotiationRejected?.(raw);
          break;
        case EventType.NegotiationExpired:
          await handlers.onNegotiationExpired?.(raw);
          break;
        case EventType.OrderCreated:
          await handlers.onOrderCreated?.(raw);
          break;
        case EventType.OrderPaid:
          await handlers.onOrderPaid?.(raw);
          break;
        case EventType.OrderCompleted:
          await handlers.onOrderCompleted?.(raw);
          break;
        case EventType.OrderRejected:
          await handlers.onOrderRejected?.(raw);
          break;
        case EventType.OrderExpired:
          await handlers.onOrderExpired?.(raw);
          break;
      }
    } catch (err) {
      // A handler error must never crash the socket loop — log and keep
      // listening; the reconciliation sweep is the backstop for anything
      // a failed handler didn't finish applying.
      // eslint-disable-next-line no-console
      console.error(`[cap-events] handler failed for ${event.type}:`, err);
    }
  });

  return { stop: () => stream.close() };
}

/**
 * Polling backstop: sweeps every non-terminal Order row and reconciles it
 * against CAP's actual current status. Run this on an interval (30-60s) and
 * unconditionally right after any suspected reconnect, since the SDK offers
 * no event-replay/cursor API to prove no events were missed while offline.
 * Returns the number of rows whose status actually changed.
 */
export async function reconcileAfterReconnect(): Promise<number> {
  const client = getCapClient();
  const pending = await prisma.order.findMany({ where: { status: { in: NON_TERMINAL_ORDER_STATUSES } } });

  let changed = 0;
  for (const order of pending) {
    if (order.orderId) {
      const capOrder = await client.getOrder(order.orderId);
      if (capOrder.status !== order.status) {
        await prisma.order.update({
          where: { id: order.id },
          data: {
            status: capOrder.status,
            createTxHash: capOrder.createTxHash || order.createTxHash,
            payTxHash: capOrder.payTxHash || order.payTxHash,
            deliverTxHash: capOrder.deliverTxHash || order.deliverTxHash,
            rejectTxHash: capOrder.rejectTxHash || order.rejectTxHash,
            clearTxHash: capOrder.clearTxHash || order.clearTxHash,
          },
        });
        changed++;
      }
    } else if (order.negotiationId) {
      const negotiation = await client.getNegotiation(order.negotiationId);
      if (negotiation.status === 'rejected' || negotiation.status === 'expired') {
        await prisma.order.update({ where: { id: order.id }, data: { status: negotiation.status } });
        changed++;
      }
    }
  }
  return changed;
}
