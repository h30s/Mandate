import { notFound } from 'next/navigation';
import { prisma } from '@/db/prisma';
import { exportReceiptGraph, redactReceiptGraph } from '@/receipt/receipt-graph';
import { ReceiptEntries } from '../../receipts/_components/receipt-entries';

export const dynamic = 'force-dynamic';

export default async function SharedReceiptPage({ params }: { params: { token: string } }) {
  const mandate = await prisma.mandate.findUnique({ where: { shareToken: params.token } });
  if (!mandate) notFound();

  const graph = redactReceiptGraph(await exportReceiptGraph(mandate.id));

  return (
    <>
      <h1>Receipt graph — {mandate.name}</h1>
      <p className="subtitle">
        A redacted public view of this mandate&apos;s append-only receipt graph. Provider identities and
        on-chain transaction/order/negotiation IDs are hidden; amounts, findings, verdicts, and reason codes
        are shown exactly as recorded. Exported {graph.exportedAt}.
      </p>

      <div className="panel">
        <ReceiptEntries entries={graph.entries} />
      </div>
    </>
  );
}
