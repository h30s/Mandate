import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/db/prisma';
import { appendReceiptEntry } from '@/receipt/receipt-graph';
import { canTransition, type MandateState } from '@/mandate/state-machine';

const OPEN_ORDER_STATUSES_EXCLUDED = ['completed', 'rejected', 'expired', 'create_failed', 'pay_failed', 'deliver_failed'];

/**
 * Operator emergency stop — available from any non-terminal state (PRD
 * Section 13, Flow D), not just ARMED. Revoking blocks all *future* spend
 * immediately: REVOKED is not in ACTIVE_MANDATE_STATES (src/policy/rules.ts),
 * so every subsequent hireForCapability() call is denied by the policy gate
 * on its next evaluation. It does not, and cannot, unwind orders already
 * paid for — those settle under CAP's own escrow/delivery behavior
 * independent of this mandate's state, which is why the receipt entry below
 * states explicitly whether anything was left in flight at revoke time.
 */
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const mandate = await prisma.mandate.findUnique({ where: { id: params.id } });
  if (!mandate) {
    return NextResponse.json({ reason: 'mandate not found' }, { status: 404 });
  }
  if (!canTransition(mandate.state as MandateState, 'REVOKED')) {
    return NextResponse.json({ reason: `mandate is in terminal state ${mandate.state} — cannot revoke` }, { status: 409 });
  }

  const openOrders = await prisma.order.count({
    where: { mandateId: mandate.id, status: { notIn: OPEN_ORDER_STATUSES_EXCLUDED } },
  });

  await prisma.mandate.update({ where: { id: mandate.id }, data: { state: 'REVOKED' } });
  await appendReceiptEntry({
    mandateId: mandate.id,
    entryType: 'CONTROL',
    payload: {
      action: 'revoke',
      openOrdersAtRevocation: openOrders,
      detail:
        openOrders > 0
          ? `operator revoked the mandate; all future spend is blocked immediately, but ${openOrders} order(s) already committed remain in whatever state CAP's escrow left them in — revoking does not unwind funds already paid`
          : 'operator revoked the mandate; all future spend is blocked immediately, no orders were left in flight',
    },
  });

  return NextResponse.json({ reason: 'mandate revoked', mandateId: mandate.id }, { status: 200 });
}
