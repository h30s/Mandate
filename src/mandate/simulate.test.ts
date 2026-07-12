import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FakeDb } from '../testing/fake-prisma.js';

vi.mock('../db/prisma.js', async () => {
  const { createFakeDb, createFakePrisma } = await import('../testing/fake-prisma.js');
  const db = createFakeDb();
  const prisma = createFakePrisma(db);
  return { prisma, __fakeDb: db };
});

import * as dbModule from '../db/prisma.js';
import { simulateMandateRun } from './simulate.js';
import type { PolicyConfigInput } from '../policy/rules.js';

const fakeDb = (dbModule as unknown as { __fakeDb: FakeDb }).__fakeDb;
const NOW = new Date('2026-07-12T00:00:00.000Z').toISOString();

function seedAllowlistEntry(overrides: { capability: string; serviceId: string; agentName: string; priceUsdc: string; active?: boolean }) {
  fakeDb.allowlist.push({
    id: `allow_${fakeDb.allowlist.length + 1}`,
    capability: overrides.capability,
    serviceId: overrides.serviceId,
    agentName: overrides.agentName,
    priceUsdc: overrides.priceUsdc,
    slaSeconds: 3600,
    active: overrides.active ?? true,
    verifiedLiveAt: NOW ? new Date(NOW) : null,
    notes: null,
    createdAt: new Date(0),
  });
}

function policyConfig(overrides: Partial<PolicyConfigInput> = {}): PolicyConfigInput {
  return {
    totalBudgetUsdc: '100.00',
    perOrderCapUsdc: '50.00',
    contingencyUsdc: '0.00',
    allowedCapabilities: ['security_assessment'],
    maxReplacementsPerCapability: 1,
    denyIfCriticalFinding: true,
    minPassingVerdicts: 1,
    deadlineSeconds: 86400,
    ...overrides,
  };
}

beforeEach(() => {
  fakeDb.mandates.length = 0;
  fakeDb.policyConfigs.length = 0;
  fakeDb.orders.length = 0;
  fakeDb.deliveries.length = 0;
  fakeDb.receiptEntries.length = 0;
  fakeDb.allowlist.length = 0;
});

describe('simulateMandateRun', () => {
  it('picks the cheapest active provider for each allowed capability', async () => {
    seedAllowlistEntry({ capability: 'security_assessment', serviceId: 'svc-expensive', agentName: 'Expensive Co', priceUsdc: '5.00' });
    seedAllowlistEntry({ capability: 'security_assessment', serviceId: 'svc-cheap', agentName: 'Cheap Co', priceUsdc: '1.00' });

    const result = await simulateMandateRun(policyConfig(), NOW);

    expect(result.hires).toHaveLength(1);
    expect(result.hires[0]!.provider?.serviceId).toBe('svc-cheap');
    expect(result.hires[0]!.decision?.allow).toBe(true);
    expect(result.projectedSpendIfSubcontractedOnly).toBe('1.000000');
  });

  it('denies with DENY_TOTAL_BUDGET_EXCEEDED when budget is too small', async () => {
    seedAllowlistEntry({ capability: 'security_assessment', serviceId: 'svc-a', agentName: 'A', priceUsdc: '10.00' });

    const result = await simulateMandateRun(policyConfig({ totalBudgetUsdc: '1.00', perOrderCapUsdc: '50.00' }), NOW);

    expect(result.anyDenials).toBe(true);
    expect(result.hires[0]!.decision?.reasonCode).toBe('DENY_TOTAL_BUDGET_EXCEEDED');
    expect(result.projectedSpendIfSubcontractedOnly).toBe('0.000000');
  });

  it('makes no database writes — it is a pure dry run', async () => {
    seedAllowlistEntry({ capability: 'security_assessment', serviceId: 'svc-a', agentName: 'A', priceUsdc: '1.00' });

    await simulateMandateRun(policyConfig(), NOW);

    expect(fakeDb.mandates).toHaveLength(0);
    expect(fakeDb.orders).toHaveLength(0);
    expect(fakeDb.receiptEntries).toHaveLength(0);
    expect(fakeDb.policyConfigs).toHaveLength(0);
  });

  it('returns a null provider/decision for a capability with no active allowlist row, without throwing', async () => {
    const result = await simulateMandateRun(policyConfig({ allowedCapabilities: ['repo_quality_assessment'] }), NOW);

    expect(result.hires).toHaveLength(1);
    expect(result.hires[0]).toEqual({ capability: 'repo_quality_assessment', phase: 'subcontracted', provider: null, decision: null });
    expect(result.anyDenials).toBe(false);
  });

  it('only counts downstream spend in the downstream-inclusive projection', async () => {
    seedAllowlistEntry({ capability: 'security_assessment', serviceId: 'svc-a', agentName: 'A', priceUsdc: '2.00' });
    seedAllowlistEntry({ capability: 'preview_deployment', serviceId: 'svc-b', agentName: 'B', priceUsdc: '3.00' });

    const result = await simulateMandateRun(
      policyConfig({ allowedCapabilities: ['security_assessment', 'preview_deployment'] }),
      NOW,
    );

    expect(result.projectedSpendIfSubcontractedOnly).toBe('2.000000');
    expect(result.projectedSpendIfDownstreamAlsoProceeds).toBe('5.000000');
  });
});
