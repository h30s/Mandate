import 'dotenv/config';
import { startEventLoop, reconcileAfterReconnect } from './cap/events.js';
import {
  handleOutboundOrderCreated,
  handleOutboundOrderCompleted,
  handleOutboundOrderTerminalFailure,
} from './mandate/orchestrator.js';
import { buildInboundProviderHandlers } from './provider/release-mandate-provider.js';
import { prisma } from './db/prisma.js';

const RECONCILE_INTERVAL_MS = 45_000;

/**
 * Long-running entrypoint: owns the single persistent CAP WebSocket
 * connection plus the periodic reconciliation sweep. Deliberately separate
 * from the Next.js dashboard/API process — a serverless-style route handler
 * is the wrong home for a socket that must stay open for the mandate's
 * entire lifetime.
 */
async function main() {
  const defaultPolicyConfig = await prisma.policyConfig.findFirst({ orderBy: { createdAt: 'asc' } });
  const inboundHandlers = defaultPolicyConfig ? buildInboundProviderHandlers(defaultPolicyConfig.id) : {};
  if (!defaultPolicyConfig) {
    // eslint-disable-next-line no-console
    console.warn('[worker] no PolicyConfig exists yet — inbound-hire provider path is disabled until one is seeded');
  }

  const { stop } = await startEventLoop({
    onNegotiationCreated: inboundHandlers.onNegotiationCreated,
    onOrderPaid: inboundHandlers.onOrderPaid,
    onOrderCreated: (e) => (e.orderId ? handleOutboundOrderCreated(e.orderId, e.negotiationId) : Promise.resolve()),
    onOrderCompleted: (e) => (e.orderId ? handleOutboundOrderCompleted(e.orderId) : Promise.resolve()),
    onOrderRejected: (e) => (e.orderId ? handleOutboundOrderTerminalFailure(e.orderId, 'rejected') : Promise.resolve()),
    onOrderExpired: (e) => (e.orderId ? handleOutboundOrderTerminalFailure(e.orderId, 'expired') : Promise.resolve()),
  });

  // eslint-disable-next-line no-console
  console.log('[worker] CAP event loop connected');

  const reconcileTimer = setInterval(async () => {
    try {
      const changed = await reconcileAfterReconnect();
      if (changed > 0) {
        // eslint-disable-next-line no-console
        console.log(`[worker] reconciliation sweep corrected ${changed} order(s)`);
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[worker] reconciliation sweep failed:', err);
    }
  }, RECONCILE_INTERVAL_MS);

  const shutdown = () => {
    clearInterval(reconcileTimer);
    stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[worker] fatal startup error:', err);
  process.exit(1);
});
