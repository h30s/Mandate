import { simulateMandateRun } from '@/mandate/simulate';
import { createAndArmMandate } from '../actions';

export const dynamic = 'force-dynamic';

function decisionBadgeClass(decision: { allow: boolean } | null): string {
  if (!decision) return 'neutral';
  return decision.allow ? 'ok' : 'danger';
}

export default async function PreviewMandatePage({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined };
}) {
  const name = String(searchParams.name ?? '');
  const repoOwner = String(searchParams.repoOwner ?? '');
  const repoName = String(searchParams.repoName ?? '');
  const totalBudgetUsdc = String(searchParams.totalBudgetUsdc ?? '0');
  const perOrderCapUsdc = String(searchParams.perOrderCapUsdc ?? '0');
  const contingencyUsdc = String(searchParams.contingencyUsdc ?? '0');
  const deadlineSeconds = Number(searchParams.deadlineSeconds ?? 86400);
  const maxReplacementsPerCapability = Number(searchParams.maxReplacementsPerCapability ?? 1);
  const minPassingVerdicts = Number(searchParams.minPassingVerdicts ?? 2);
  const allowedCapabilities = (Array.isArray(searchParams.allowedCapabilities)
    ? searchParams.allowedCapabilities
    : searchParams.allowedCapabilities
      ? [searchParams.allowedCapabilities]
      : []) as string[];

  const result = await simulateMandateRun({
    totalBudgetUsdc,
    perOrderCapUsdc,
    contingencyUsdc,
    allowedCapabilities,
    maxReplacementsPerCapability,
    denyIfCriticalFinding: true,
    minPassingVerdicts,
    deadlineSeconds,
  });

  return (
    <>
      <h1>Preview — {name || '(unnamed mandate)'}</h1>
      <p className="subtitle mono-id">{repoOwner}/{repoName}</p>

      <div className="panel">
        <strong>This is a dry run.</strong>
        <p style={{ color: 'var(--text-dim)', marginBottom: 0 }}>
          No CAP negotiation, no payment, and no database write occurs on this page. The provider and price
          shown are today&apos;s cheapest allowlisted match for each capability — the same figure the real
          orchestrator would use if you arm this mandate right now, but it can go stale if the allowlist
          changes before a real trigger fires.
        </p>
      </div>

      <div className="grid-3">
        <div className="stat">
          <div className="label">Projected spend (assessments only)</div>
          <div className="value">{result.projectedSpendIfSubcontractedOnly} USDC</div>
        </div>
        <div className="stat">
          <div className="label">Projected spend (if downstream also proceeds)</div>
          <div className="value">{result.projectedSpendIfDownstreamAlsoProceeds} USDC</div>
        </div>
        <div className="stat">
          <div className="label">Any policy denials?</div>
          <div className="value">{result.anyDenials ? 'Yes' : 'No'}</div>
        </div>
      </div>

      <h2>Projected hires</h2>
      {result.hires.length === 0 ? (
        <div className="empty-state">No capabilities selected — nothing would be hired.</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Capability</th>
              <th>Phase</th>
              <th>Provider</th>
              <th>Price</th>
              <th>Policy gate</th>
            </tr>
          </thead>
          <tbody>
            {result.hires.map((hire) => (
              <tr key={hire.capability}>
                <td>{hire.capability}</td>
                <td>{hire.phase}</td>
                <td className="mono-id">{hire.provider?.serviceId ?? '— none allowlisted —'}</td>
                <td>{hire.provider?.priceUsdc ?? '—'}</td>
                <td>
                  {hire.decision ? (
                    <span className={`badge ${decisionBadgeClass(hire.decision)}`}>{hire.decision.reasonCode}</span>
                  ) : (
                    <span className="badge neutral">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="control-bar">
        <a href="/mandates/new" className="btn secondary">← Back and edit</a>
        <form action={createAndArmMandate}>
          <input type="hidden" name="name" value={name} />
          <input type="hidden" name="repoOwner" value={repoOwner} />
          <input type="hidden" name="repoName" value={repoName} />
          <input type="hidden" name="totalBudgetUsdc" value={totalBudgetUsdc} />
          <input type="hidden" name="perOrderCapUsdc" value={perOrderCapUsdc} />
          <input type="hidden" name="contingencyUsdc" value={contingencyUsdc} />
          <input type="hidden" name="deadlineSeconds" value={deadlineSeconds} />
          <input type="hidden" name="maxReplacementsPerCapability" value={maxReplacementsPerCapability} />
          <input type="hidden" name="minPassingVerdicts" value={minPassingVerdicts} />
          {allowedCapabilities.map((cap) => (
            <input key={cap} type="hidden" name="allowedCapabilities" value={cap} />
          ))}
          <button type="submit">Looks right — create &amp; arm mandate</button>
        </form>
      </div>
    </>
  );
}
