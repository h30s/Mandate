import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/db/prisma';
import { appendReceiptEntry } from '@/receipt/receipt-graph';

/**
 * Only legal from ARMED (state-machine.ts: ARMED <-> PAUSED). Once a trigger
 * has fired, the run is mid-flight across real CAP orders and "pausing" a
 * partially-executed procurement isn't a safe operation — use /revoke instead.
 */
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const mandate = await prisma.mandate.findUnique({ where: { id: params.id } });
  if (!mandate) {
    return NextResponse.json({ reason: 'mandate not found' }, { status: 404 });
  }
  if (mandate.state !== 'ARMED') {
    return NextResponse.json({ reason: `mandate is in state ${mandate.state} — can only pause an ARMED mandate before its trigger fires` }, { status: 409 });
  }

  await prisma.mandate.update({ where: { id: mandate.id }, data: { state: 'PAUSED' } });
  await appendReceiptEntry({
    mandateId: mandate.id,
    entryType: 'CONTROL',
    payload: { action: 'pause', detail: 'operator paused the mandate; it will not react to any trigger until resumed' },
  });

  return NextResponse.json({ reason: 'mandate paused', mandateId: mandate.id }, { status: 200 });
}
