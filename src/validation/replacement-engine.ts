import { prisma } from '../db/prisma.js';
import { pickCheapestProvider } from '../config/provider-allowlist.js';

/**
 * Decides whether a failed delivery should trigger a real replacement order.
 * Pure decision logic against already-known counts — the actual hiring call
 * happens in the orchestrator via cap/adapter.ts, kept separate so this rule
 * stays unit-testable without touching CAP or the DB write path.
 */
export interface ReplacementDecisionInput {
  capability: string;
  existingReplacementCount: number;
  maxReplacementsPerCapability: number;
}

export type ReplacementDecision =
  | { allowed: true }
  | { allowed: false; reasonCode: 'DENY_MAX_REPLACEMENTS_EXCEEDED' };

export function decideReplacement(input: ReplacementDecisionInput): ReplacementDecision {
  if (input.existingReplacementCount >= input.maxReplacementsPerCapability) {
    return { allowed: false, reasonCode: 'DENY_MAX_REPLACEMENTS_EXCEEDED' };
  }
  return { allowed: true };
}

/** Counts how many replacement orders already exist in a capability's replacement chain for this mandate. */
export async function countExistingReplacements(mandateId: string, capability: string): Promise<number> {
  return prisma.order.count({
    where: { mandateId, capability, isReplacementFor: { not: null } },
  });
}

/**
 * Given a failed order, finds the next allowlisted provider for the same
 * capability that hasn't already been tried in this mandate's replacement
 * chain — so a flaky provider never gets hired twice in the same chain.
 */
export async function pickReplacementProvider(
  mandateId: string,
  capability: string,
): Promise<{ serviceId: string; agentName: string; priceUsdc: string } | null> {
  const alreadyTried = await prisma.order.findMany({
    where: { mandateId, capability },
    select: { serviceId: true },
  });
  const triedServiceIds = alreadyTried.map((o) => o.serviceId);

  return pickCheapestProvider(capability, triedServiceIds);
}
