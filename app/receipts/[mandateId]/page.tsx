import { notFound } from 'next/navigation';
import { prisma } from '@/db/prisma';
import { exportReceiptGraph } from '@/receipt/receipt-graph';

export const dynamic = 'force-dynamic';

const ENTRY_TYPE_COLOR: Record<string, string> = {
  TRIGGER: 'warn',
  DECISION: 'neutral',
  ORDER: 'neutral',
  PAYMENT: 'ok',
  DELIVERY: 'neutral',
  REPLACEMENT: 'danger',
  OUTCOME: 'ok',
  CONTROL: 'warn',
};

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
        {graph.entries.length === 0 ? (
          <div className="empty-state">No receipt entries yet.</div>
        ) : (
          graph.entries.map((entry) => (
            <div className="receipt-entry" key={entry.id}>
              <div className="seq">#{entry.sequence}</div>
              <div className="body">
                <div className="type-row">
                  <span className={`badge ${ENTRY_TYPE_COLOR[entry.entryType] ?? 'neutral'}`}>{entry.entryType}</span>
                  {entry.reasonCode && <span className="reason">{entry.reasonCode}</span>}
                  <span className="reason mono-id">{entry.createdAt}</span>
                </div>
                <pre>{JSON.stringify(entry.payload, null, 2)}</pre>
              </div>
            </div>
          ))
        )}
      </div>

      <p>
        <a href={`/mandates/${mandate.id}`}>← Back to mandate dashboard</a>
      </p>
    </>
  );
}
