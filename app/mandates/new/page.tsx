import { redirect } from 'next/navigation';
import { prisma } from '@/db/prisma';
import { SUBCONTRACTED_CAPABILITIES, DOWNSTREAM_CAPABILITIES } from '@/mandate/capabilities';
import { appendReceiptEntry } from '@/receipt/receipt-graph';

async function createAndArmMandate(formData: FormData) {
  'use server';

  const name = String(formData.get('name') ?? '').trim();
  const repoOwner = String(formData.get('repoOwner') ?? '').trim();
  const repoName = String(formData.get('repoName') ?? '').trim();
  const totalBudgetUsdc = String(formData.get('totalBudgetUsdc') ?? '0');
  const perOrderCapUsdc = String(formData.get('perOrderCapUsdc') ?? '0');
  const contingencyUsdc = String(formData.get('contingencyUsdc') ?? '0');
  const deadlineSeconds = Number(formData.get('deadlineSeconds') ?? 86400);
  const maxReplacementsPerCapability = Number(formData.get('maxReplacementsPerCapability') ?? 1);
  const minPassingVerdicts = Number(formData.get('minPassingVerdicts') ?? 2);
  const allowedCapabilities = formData.getAll('allowedCapabilities').map(String);

  if (!name || !repoOwner || !repoName) {
    throw new Error('name, repoOwner, and repoName are required');
  }

  const policyConfig = await prisma.policyConfig.create({
    data: {
      name: `${name} policy`,
      totalBudgetUsdc,
      perOrderCapUsdc,
      contingencyUsdc,
      allowedCapabilities,
      maxReplacementsPerCapability,
      denyIfCriticalFinding: true,
      minPassingVerdicts,
      deadlineSeconds,
    },
  });

  const confirmationSentence = `Mandate is authorized to watch ${repoOwner}/${repoName} for a published GitHub release, and — upon trigger — to spend up to ${totalBudgetUsdc} USDC (capped at ${perOrderCapUsdc} USDC per order, ${contingencyUsdc} USDC held in reserve) hiring real CAP providers for: ${allowedCapabilities.join(', ') || '(none selected)'}. Downstream deployment/launch-content purchases only happen if the deterministic outcome gate passes.`;

  const mandate = await prisma.mandate.create({
    data: {
      name,
      repoOwner,
      repoName,
      state: 'VALIDATING',
      totalBudgetUsdc,
      perOrderCapUsdc,
      contingencyUsdc,
      acceptancePolicyJson: { minPassingVerdicts, denyIfCriticalFinding: true },
      confirmationSentence,
      policyConfigId: policyConfig.id,
    },
  });

  await prisma.mandate.update({ where: { id: mandate.id }, data: { state: 'ARMED', armedAt: new Date() } });

  await appendReceiptEntry({
    mandateId: mandate.id,
    entryType: 'DECISION',
    reasonCode: 'ALLOW_WITHIN_BUDGET',
    payload: { detail: 'mandate created and armed', confirmationSentence },
  });

  redirect(`/mandates/${mandate.id}`);
}

export default function NewMandatePage() {
  return (
    <>
      <h1>Create &amp; arm a mandate</h1>
      <p className="subtitle">
        Arming a mandate is a real authorization: once armed, a matching GitHub release webhook will
        immediately start real, paid CAP orders up to the budget below.
      </p>

      <form className="stack" action={createAndArmMandate}>
        <label>
          Name
          <input name="name" placeholder="e.g. acme-api release mandate" required />
        </label>

        <div className="row">
          <label>
            Repo owner
            <input name="repoOwner" placeholder="acme-org" required />
          </label>
          <label>
            Repo name
            <input name="repoName" placeholder="acme-api" required />
          </label>
        </div>

        <fieldset>
          <legend>Budget (USDC)</legend>
          <div className="row">
            <label>
              Total budget
              <input name="totalBudgetUsdc" type="number" step="0.01" defaultValue="5.00" required />
            </label>
            <label>
              Per-order cap
              <input name="perOrderCapUsdc" type="number" step="0.01" defaultValue="2.00" required />
            </label>
            <label>
              Contingency reserve
              <input name="contingencyUsdc" type="number" step="0.01" defaultValue="0.50" required />
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend>Policy</legend>
          <div className="row">
            <label>
              Deadline (seconds)
              <input name="deadlineSeconds" type="number" defaultValue={86400} required />
            </label>
            <label>
              Max replacements / capability
              <input name="maxReplacementsPerCapability" type="number" defaultValue={1} required />
            </label>
            <label>
              Min passing verdicts
              <input name="minPassingVerdicts" type="number" defaultValue={2} required />
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend>Allowed capabilities</legend>
          {[...SUBCONTRACTED_CAPABILITIES, ...DOWNSTREAM_CAPABILITIES].map((cap) => (
            <label key={cap} className="checkbox-row">
              <input type="checkbox" name="allowedCapabilities" value={cap} defaultChecked={SUBCONTRACTED_CAPABILITIES.includes(cap as never)} />
              {cap}
            </label>
          ))}
        </fieldset>

        <button type="submit">Arm mandate</button>
      </form>
    </>
  );
}
