import type { ReceiptGraphNode } from '@/receipt/receipt-graph';

export const ENTRY_TYPE_COLOR: Record<string, string> = {
  TRIGGER: 'warn',
  DECISION: 'neutral',
  ORDER: 'neutral',
  PAYMENT: 'ok',
  DELIVERY: 'neutral',
  REPLACEMENT: 'danger',
  OUTCOME: 'ok',
  CONTROL: 'warn',
};

export function ReceiptEntries({ entries }: { entries: ReceiptGraphNode[] }) {
  if (entries.length === 0) {
    return <div className="empty-state">No receipt entries yet.</div>;
  }

  return (
    <>
      {entries.map((entry) => (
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
      ))}
    </>
  );
}
