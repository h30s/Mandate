'use server';

import { redirect } from 'next/navigation';
import { prisma } from '@/db/prisma';
import { appendReceiptEntry } from '@/receipt/receipt-graph';
import { assertTransition } from '@/mandate/state-machine';

export async function createAndArmMandate(formData: FormData) {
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

  assertTransition(mandate.state, 'ARMED');
  await prisma.mandate.update({ where: { id: mandate.id }, data: { state: 'ARMED', armedAt: new Date() } });

  await appendReceiptEntry({
    mandateId: mandate.id,
    entryType: 'DECISION',
    reasonCode: 'ALLOW_WITHIN_BUDGET',
    payload: { detail: 'mandate created and armed', confirmationSentence },
  });

  redirect(`/mandates/${mandate.id}`);
}

/** Zero-write dry run: carries the same form fields to /mandates/new/preview via query string, no CAP calls, no DB writes. */
export async function previewMandate(formData: FormData) {
  const qs = new URLSearchParams();
  qs.set('name', String(formData.get('name') ?? ''));
  qs.set('repoOwner', String(formData.get('repoOwner') ?? ''));
  qs.set('repoName', String(formData.get('repoName') ?? ''));
  qs.set('totalBudgetUsdc', String(formData.get('totalBudgetUsdc') ?? '0'));
  qs.set('perOrderCapUsdc', String(formData.get('perOrderCapUsdc') ?? '0'));
  qs.set('contingencyUsdc', String(formData.get('contingencyUsdc') ?? '0'));
  qs.set('deadlineSeconds', String(formData.get('deadlineSeconds') ?? 86400));
  qs.set('maxReplacementsPerCapability', String(formData.get('maxReplacementsPerCapability') ?? 1));
  qs.set('minPassingVerdicts', String(formData.get('minPassingVerdicts') ?? 2));
  for (const cap of formData.getAll('allowedCapabilities').map(String)) {
    qs.append('allowedCapabilities', cap);
  }

  redirect(`/mandates/new/preview?${qs.toString()}`);
}
