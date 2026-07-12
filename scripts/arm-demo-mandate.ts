import 'dotenv/config';
import { prisma } from '../src/db/prisma.js';
import { appendReceiptEntry } from '../src/receipt/receipt-graph.js';
import { assertTransition } from '../src/mandate/state-machine.js';
import { SUBCONTRACTED_CAPABILITIES } from '../src/mandate/capabilities.js';

interface ParsedArgs {
  name: string;
  repoOwner: string;
  repoName: string;
  totalBudgetUsdc: string;
  perOrderCapUsdc: string;
  contingencyUsdc: string;
  deadlineSeconds: number;
  maxReplacementsPerCapability: number;
  minPassingVerdicts: number;
  allowedCapabilities: string[];
}

function parseArgs(): ParsedArgs {
  const raw = new Map<string, string>();
  for (const arg of process.argv.slice(2)) {
    const [key, ...rest] = arg.replace(/^--/, '').split('=');
    if (key) raw.set(key, rest.join('='));
  }

  const repoOwner = raw.get('owner');
  const repoName = raw.get('repo');
  if (!repoOwner || !repoName) {
    throw new Error('usage: tsx scripts/arm-demo-mandate.ts --owner=<repoOwner> --repo=<repoName> [--name=...] [--total=...] [--cap=...] [--contingency=...]');
  }

  return {
    name: raw.get('name') ?? `${repoOwner}/${repoName} release mandate`,
    repoOwner,
    repoName,
    totalBudgetUsdc: raw.get('total') ?? '5.00',
    perOrderCapUsdc: raw.get('cap') ?? '2.00',
    contingencyUsdc: raw.get('contingency') ?? '0.50',
    deadlineSeconds: Number(raw.get('deadline') ?? 86400),
    maxReplacementsPerCapability: Number(raw.get('maxReplacements') ?? 1),
    minPassingVerdicts: Number(raw.get('minPassingVerdicts') ?? 2),
    allowedCapabilities: [...SUBCONTRACTED_CAPABILITIES],
  };
}

/**
 * CLI equivalent of the /mandates/new form's server action — creates a
 * PolicyConfig + Mandate and arms it immediately, against the real database.
 * Useful for wiring up a demo repo without driving the browser form.
 */
async function main() {
  const args = parseArgs();

  const policyConfig = await prisma.policyConfig.create({
    data: {
      name: `${args.name} policy`,
      totalBudgetUsdc: args.totalBudgetUsdc,
      perOrderCapUsdc: args.perOrderCapUsdc,
      contingencyUsdc: args.contingencyUsdc,
      allowedCapabilities: args.allowedCapabilities,
      maxReplacementsPerCapability: args.maxReplacementsPerCapability,
      denyIfCriticalFinding: true,
      minPassingVerdicts: args.minPassingVerdicts,
      deadlineSeconds: args.deadlineSeconds,
    },
  });

  const confirmationSentence = `Mandate is authorized to watch ${args.repoOwner}/${args.repoName} for a published GitHub release, and — upon trigger — to spend up to ${args.totalBudgetUsdc} USDC (capped at ${args.perOrderCapUsdc} USDC per order, ${args.contingencyUsdc} USDC held in reserve) hiring real CAP providers for: ${args.allowedCapabilities.join(', ')}. Downstream deployment/launch-content purchases only happen if the deterministic outcome gate passes.`;

  const mandate = await prisma.mandate.create({
    data: {
      name: args.name,
      repoOwner: args.repoOwner,
      repoName: args.repoName,
      state: 'VALIDATING',
      totalBudgetUsdc: args.totalBudgetUsdc,
      perOrderCapUsdc: args.perOrderCapUsdc,
      contingencyUsdc: args.contingencyUsdc,
      acceptancePolicyJson: { minPassingVerdicts: args.minPassingVerdicts, denyIfCriticalFinding: true },
      confirmationSentence,
      policyConfigId: policyConfig.id,
    },
  });

  assertTransition(mandate.state, 'ARMED');
  await prisma.mandate.update({ where: { id: mandate.id }, data: { state: 'ARMED', armedAt: new Date() } });

  await appendReceiptEntry({
    mandateId: mandate.id,
    entryType: 'DECISION',
    reasonCode: 'ALLOW_WITHIN_BUDGET',
    payload: { detail: 'mandate created and armed via arm-demo-mandate CLI', confirmationSentence },
  });

  // eslint-disable-next-line no-console
  console.log(`[arm-demo-mandate] armed mandate ${mandate.id} for ${args.repoOwner}/${args.repoName}`);
  // eslint-disable-next-line no-console
  console.log(`[arm-demo-mandate] dashboard: https://mandate-croo.vercel.app/mandates/${mandate.id}`);
}

main()
  .catch((err) => {
    // eslint-disable-next-line no-console
    console.error('[arm-demo-mandate] failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
