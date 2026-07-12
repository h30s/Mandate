import { notFound } from 'next/navigation';
import { prisma } from '@/db/prisma';

export const dynamic = 'force-dynamic';

export default async function OrderDetailPage({ params }: { params: { orderId: string } }) {
  const order = await prisma.order.findUnique({
    where: { id: params.orderId },
    include: { delivery: true, mandate: true, replacementFor: true, replacedBy: true },
  });

  if (!order) notFound();

  const txHashes = [
    ['create', order.createTxHash],
    ['pay', order.payTxHash],
    ['deliver', order.deliverTxHash],
    ['reject', order.rejectTxHash],
    ['clear', order.clearTxHash],
  ].filter(([, hash]) => hash) as [string, string][];

  return (
    <>
      <h1>Order — {order.capability}</h1>
      <p className="subtitle mono-id">order {order.id} · mandate <a href={`/mandates/${order.mandateId}`}>{order.mandate.name}</a></p>

      <div className="grid-2">
        <div className="panel">
          <h2 style={{ marginTop: 0 }}>CAP details</h2>
          <table>
            <tbody>
              <tr><td>Direction</td><td>{order.direction}</td></tr>
              <tr><td>Service ID</td><td className="mono-id">{order.serviceId}</td></tr>
              <tr><td>Negotiation ID</td><td className="mono-id">{order.negotiationId ?? '—'}</td></tr>
              <tr><td>Order ID (CAP)</td><td className="mono-id">{order.orderId ?? '—'}</td></tr>
              <tr><td>Status</td><td><span className="badge warn">{order.status}</span></td></tr>
              <tr><td>Price</td><td>{order.priceUsdc.toString()} USDC</td></tr>
              {order.replacementFor && (
                <tr><td>Replacement for</td><td><a href={`/orders/${order.replacementFor.id}`}>{order.replacementFor.capability} ({order.replacementFor.serviceId})</a></td></tr>
              )}
              {order.replacedBy.length > 0 && (
                <tr><td>Replaced by</td><td><a href={`/orders/${order.replacedBy[0]!.id}`}>{order.replacedBy[0]!.serviceId}</a></td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="panel">
          <h2 style={{ marginTop: 0 }}>Transaction hashes</h2>
          {txHashes.length === 0 ? (
            <p style={{ color: 'var(--text-dim)' }}>No on-chain transactions recorded yet.</p>
          ) : (
            <table>
              <tbody>
                {txHashes.map(([label, hash]) => (
                  <tr key={label}><td>{label}</td><td className="mono-id">{hash}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {order.delivery && (
        <>
          <h2>Delivery</h2>
          <div className="panel">
            <div className="grid-2" style={{ marginBottom: 12 }}>
              <div className="stat">
                <div className="label">Validation outcome</div>
                <div className="value">{order.delivery.validationOutcome}</div>
              </div>
              <div className="stat">
                <div className="label">CAP delivery status</div>
                <div className="value">{order.delivery.capStatus ?? '—'}</div>
              </div>
            </div>
            <strong>Content hash</strong>
            <p className="mono-id">{order.delivery.contentHash ?? '—'}</p>
            <strong>Delivered content</strong>
            <pre>{JSON.stringify(order.delivery.deliverableSchema ?? order.delivery.deliverableText, null, 2)}</pre>
            <strong>Schema validation result</strong>
            <pre>{JSON.stringify(order.delivery.schemaValidationResult, null, 2)}</pre>
          </div>
        </>
      )}
    </>
  );
}
