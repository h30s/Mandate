import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/db/prisma';
import { appendReceiptEntry } from '@/receipt/receipt-graph';

/**
 * Generates (idempotently) a redacted public share link for this mandate and
 * redirects the operator straight to it. The token is unguessable (128-bit
 * random hex) but this is obscurity, not access control — matches this
 * codebase's existing unauthenticated /receipts/[mandateId] page.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const mandate = await prisma.mandate.findUnique({ where: { id: params.id } });
  if (!mandate) {
    return NextResponse.json({ reason: 'mandate not found' }, { status: 404 });
  }

  let token = mandate.shareToken;
  if (!token) {
    token = randomBytes(16).toString('hex');
    await prisma.mandate.update({ where: { id: mandate.id }, data: { shareToken: token } });
    await appendReceiptEntry({
      mandateId: mandate.id,
      entryType: 'CONTROL',
      payload: { action: 'generate_share_link', detail: 'operator generated a redacted public share link for this mandate' },
    });
  }

  return NextResponse.redirect(new URL(`/share/${token}`, req.url), { status: 303 });
}
