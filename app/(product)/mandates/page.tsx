import { prisma } from '@/db/prisma';

export const dynamic = 'force-dynamic';

function stateBadgeClass(state: string): string {
  if (state === 'COMPLETE') return 'ok';
  if (state === 'SAFE_STOP' || state === 'REVOKED') return 'danger';
  if (state === 'DRAFT' || state === 'PAUSED') return 'neutral';
  return 'warn';
}

export default async function MandatesListPage() {
  const mandates = await prisma.mandate.findMany({
    orderBy: { createdAt: 'desc' },
    include: { orders: { select: { id: true } } },
  });

  return (
    <>
      <h1>Mandates</h1>
      <p className="subtitle">Every mandate this instance has armed, triggered, or been hired to run.</p>

      {mandates.length === 0 ? (
        <div className="empty-state">
          No mandates yet. <a href="/mandates/new">Create one</a> to arm a repo for a real release trigger.
        </div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Repo</th>
              <th>State</th>
              <th>Spent / Budget (USDC)</th>
              <th>Orders</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {mandates.map((m) => (
              <tr key={m.id}>
                <td>{m.name}</td>
                <td className="mono-id">{m.repoOwner}/{m.repoName}</td>
                <td><span className={`badge ${stateBadgeClass(m.state)}`}>{m.state}</span></td>
                <td>{m.spentUsdc.toString()} / {m.totalBudgetUsdc.toString()}</td>
                <td>{m.orders.length}</td>
                <td>
                  <a href={`/mandates/${m.id}`}>dashboard</a>{' '}
                  <a href={`/receipts/${m.id}`}>receipts</a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
