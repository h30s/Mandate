import { prisma } from '@/db/prisma';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

function orderStatusBadgeClass(status: string): string {
  if (status === 'completed') return 'ok';
  if (['rejected', 'expired', 'create_failed', 'pay_failed', 'deliver_failed', 'rejecting'].includes(status)) return 'danger';
  return 'warn';
}

function validationBadgeClass(outcome: string): string {
  if (outcome === 'PASS') return 'ok';
  if (outcome === 'FAIL') return 'danger';
  if (outcome === 'REPLACED') return 'neutral';
  return 'warn';
}

export default async function MandateDashboardPage({ params }: { params: { id: string } }) {
  const mandate = await prisma.mandate.findUnique({
    where: { id: params.id },
    include: {
      policyConfig: true,
      orders: { include: { delivery: true }, orderBy: { createdAt: 'asc' } },
    },
  });

  if (!mandate) notFound();

  return (
    <>
      <h1>{mandate.name}</h1>
      <p className="subtitle mono-id">{mandate.repoOwner}/{mandate.repoName} — mandate {mandate.id}</p>

      <div className="grid-3">
        <div className="stat">
          <div className="label">State</div>
          <div className="value">{mandate.state}</div>
        </div>
        <div className="stat">
          <div className="label">Spent / Budget</div>
          <div className="value">{mandate.spentUsdc.toString()} / {mandate.totalBudgetUsdc.toString()} USDC</div>
        </div>
        <div className="stat">
          <div className="label">Orders</div>
          <div className="value">{mandate.orders.length}</div>
        </div>
      </div>

      <div className="panel">
        <strong>Confirmation sentence</strong>
        <p style={{ color: 'var(--text-dim)', marginBottom: 0 }}>{mandate.confirmationSentence}</p>
      </div>

      <div className="control-bar">
        {mandate.state === 'ARMED' && (
          <form action={`/api/mandates/${mandate.id}/fire`} method="post">
            <button type="submit">Fire trigger now (demo control)</button>
          </form>
        )}
        {mandate.state === 'ARMED' && (
          <form action={`/api/mandates/${mandate.id}/pause`} method="post">
            <button type="submit" className="secondary">Pause</button>
          </form>
        )}
        {mandate.state === 'PAUSED' && (
          <form action={`/api/mandates/${mandate.id}/resume`} method="post">
            <button type="submit" className="secondary">Resume</button>
          </form>
        )}
        {!['COMPLETE', 'SAFE_STOP', 'REVOKED'].includes(mandate.state) && (
          <form action={`/api/mandates/${mandate.id}/revoke`} method="post">
            <button type="submit" className="danger">Revoke</button>
          </form>
        )}
        <form action={`/api/mandates/${mandate.id}/share`} method="post">
          <button type="submit" className="secondary">{mandate.shareToken ? 'View share link' : 'Generate share link'}</button>
        </form>
      </div>
      {mandate.shareToken && (
        <p className="mono-id">
          Redacted public link: <a href={`/share/${mandate.shareToken}`}>/share/{mandate.shareToken}</a>
        </p>
      )}
      {mandate.state === 'PAUSED' && (
        <p style={{ color: 'var(--text-dim)' }}>Paused — this mandate will not react to any trigger until resumed.</p>
      )}
      {mandate.state === 'REVOKED' && (
        <p style={{ color: 'var(--text-dim)' }}>
          Revoked — no further spend will occur. Orders already committed before revocation are not unwound; see the
          receipt graph for what was open at revocation time.
        </p>
      )}

      <p>
        <a href={`/receipts/${mandate.id}`}>→ View full receipt graph</a>
      </p>

      <h2>Orders</h2>
      {mandate.orders.length === 0 ? (
        <div className="empty-state">No orders placed yet — this mandate hasn&apos;t been triggered.</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Capability</th>
              <th>Direction</th>
              <th>Provider</th>
              <th>Status</th>
              <th>Price</th>
              <th>Validation</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {mandate.orders.map((order) => (
              <tr key={order.id}>
                <td>{order.capability}{order.isReplacementFor ? ' (replacement)' : ''}</td>
                <td>{order.direction}</td>
                <td className="mono-id">{order.serviceId}</td>
                <td><span className={`badge ${orderStatusBadgeClass(order.status)}`}>{order.status}</span></td>
                <td>{order.priceUsdc.toString()}</td>
                <td>
                  {order.delivery ? (
                    <span className={`badge ${validationBadgeClass(order.delivery.validationOutcome)}`}>{order.delivery.validationOutcome}</span>
                  ) : (
                    <span className="badge neutral">—</span>
                  )}
                </td>
                <td><a href={`/orders/${order.id}`}>detail</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
