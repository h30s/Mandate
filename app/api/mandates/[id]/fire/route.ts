import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/db/prisma';
import { appendReceiptEntry } from '@/receipt/receipt-graph';
import { triggerMandate } from '@/mandate/orchestrator';

/**
 * Manual demo control: lets an operator fire an already-ARMED mandate's
 * trigger from the dashboard without waiting on a real GitHub release event.
 * Distinct from /api/webhooks/github — this path is same-origin/trusted and
 * skips signature verification entirely, so it must never be exposed
 * unauthenticated in a real deployment beyond this hackathon demo.
 */
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const mandate = await prisma.mandate.findUnique({ where: { id: params.id } });
  if (!mandate) {
    return NextResponse.json({ reason: 'mandate not found' }, { status: 404 });
  }
  if (mandate.state !== 'ARMED') {
    return NextResponse.json({ reason: `mandate is in state ${mandate.state}, not ARMED — cannot fire` }, { status: 409 });
  }

  await prisma.mandate.update({ where: { id: mandate.id }, data: { state: 'TRIGGERED' } });
  await appendReceiptEntry({
    mandateId: mandate.id,
    entryType: 'TRIGGER',
    payload: { source: 'manual-demo-control', detail: 'fired from the dashboard, not a real GitHub webhook' },
  });

  await triggerMandate(mandate.id);

  return NextResponse.json({ reason: 'mandate triggered', mandateId: mandate.id }, { status: 202 });
}
