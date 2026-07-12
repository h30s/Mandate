import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/db/prisma';
import { appendReceiptEntry } from '@/receipt/receipt-graph';

/** Only legal from PAUSED (state-machine.ts: PAUSED -> ARMED). */
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const mandate = await prisma.mandate.findUnique({ where: { id: params.id } });
  if (!mandate) {
    return NextResponse.json({ reason: 'mandate not found' }, { status: 404 });
  }
  if (mandate.state !== 'PAUSED') {
    return NextResponse.json({ reason: `mandate is in state ${mandate.state} — can only resume a PAUSED mandate` }, { status: 409 });
  }

  await prisma.mandate.update({ where: { id: mandate.id }, data: { state: 'ARMED' } });
  await appendReceiptEntry({
    mandateId: mandate.id,
    entryType: 'CONTROL',
    payload: { action: 'resume', detail: 'operator resumed the mandate; it is armed and watching for its trigger again' },
  });

  return NextResponse.json({ reason: 'mandate resumed', mandateId: mandate.id }, { status: 200 });
}
