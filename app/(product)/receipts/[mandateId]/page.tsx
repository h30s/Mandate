import { notFound } from 'next/navigation';
import { prisma } from '@/db/prisma';
import { exportReceiptGraph } from '@/receipt/receipt-graph';
import { ReceiptEntries } from '../_components/receipt-entries';

export const dynamic = 'force-dynamic';

export default async function ReceiptGraphPage({ params }: { params: { mandateId: string } }) {
  const mandate = await prisma.mandate.findUnique({ where: { id: params.mandateId } });
  if (!mandate) notFound();

  const graph = await exportReceiptGraph(params.mandateId);

  return (
    <>
      <h1>Receipt graph — {mandate.name}</h1>
      <p className="subtitle">
        Every trigger, policy decision, order, payment, delivery, replacement, and outcome for this mandate,
        in the exact append-only sequence they were written. Nothing here can be edited or deleted after the
        fact — enforced at the database role level, not just application discipline. Exported {graph.exportedAt}.
      </p>

      <div className="panel">
        <ReceiptEntries entries={graph.entries} />
      </div>

      <p>
        <a href={`/mandates/${mandate.id}`}>← Back to mandate dashboard</a>
      </p>
    </>
  );
}
