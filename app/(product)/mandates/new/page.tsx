import { SUBCONTRACTED_CAPABILITIES, DOWNSTREAM_CAPABILITIES } from '@/mandate/capabilities';
import { createAndArmMandate, previewMandate } from './actions';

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

        <div className="control-bar">
          <button type="submit" formAction={previewMandate} className="secondary">Preview (dry run)</button>
          <button type="submit" formAction={createAndArmMandate}>Create &amp; arm mandate</button>
        </div>
      </form>
    </>
  );
}
