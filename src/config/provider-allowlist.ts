import { prisma } from '../db/prisma.js';
import type { AllowlistEntryInput } from '../policy/rules.js';

/**
 * The real substitute for the PRD's unverified named subcontractor agents —
 * seeded from whatever a human actually finds live on agent.croo.network
 * (see scripts/seed-provider-allowlist.ts), never hardcoded in application
 * code. This module is the only place orchestration logic reads that table.
 */

export async function loadAllowlistForPolicyEngine(): Promise<AllowlistEntryInput[]> {
  const entries = await prisma.providerAllowlistEntry.findMany();
  return entries.map((e) => ({ capability: e.capability, serviceId: e.serviceId, active: e.active }));
}

export interface AllowlistCandidate {
  serviceId: string;
  agentName: string;
  priceUsdc: string;
}

/** Cheapest active provider for a capability, optionally excluding already-tried service IDs (for replacement chains). */
export async function pickCheapestProvider(
  capability: string,
  excludeServiceIds: string[] = [],
): Promise<AllowlistCandidate | null> {
  const candidates = await prisma.providerAllowlistEntry.findMany({
    where: { capability, active: true },
    orderBy: { priceUsdc: 'asc' },
  });
  const next = candidates.find((c) => !excludeServiceIds.includes(c.serviceId));
  if (!next) return null;
  return { serviceId: next.serviceId, agentName: next.agentName, priceUsdc: next.priceUsdc.toString() };
}
