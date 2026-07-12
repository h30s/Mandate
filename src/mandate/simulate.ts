import { evaluate, microsToUsdc, toMicros } from '../policy/engine.js';
import type { PolicyConfigInput, ProposedAction } from '../policy/rules.js';
import { pickCheapestProvider } from '../config/provider-allowlist.js';
import { SUBCONTRACTED_CAPABILITIES, DOWNSTREAM_CAPABILITIES } from './capabilities.js';

/**
 * Dry-run projection of what triggerMandate() would do for a not-yet-armed
 * policy config: which provider would be hired per capability, at what
 * price, and whether the policy gate would allow it. Reads the same
 * read-only helpers (pickCheapestProvider, evaluate) the real orchestrator
 * uses and makes zero database writes and zero CAP network calls.
 */

export interface SimulatedHire {
  capability: string;
  phase: 'subcontracted' | 'downstream';
  provider: { serviceId: string; agentName: string; priceUsdc: string } | null;
  decision: { allow: boolean; reasonCode: string; detail: string } | null;
}

export interface SimulationResult {
  hires: SimulatedHire[];
  projectedSpendIfSubcontractedOnly: string;
  projectedSpendIfDownstreamAlsoProceeds: string;
  anyDenials: boolean;
}

export async function simulateMandateRun(policyConfig: PolicyConfigInput, now: string = new Date().toISOString()): Promise<SimulationResult> {
  const hires: SimulatedHire[] = [];
  let runningSpend = 0n;
  let subcontractedSpend = 0n;
  let anyDenials = false;

  const phases: { phase: SimulatedHire['phase']; capabilities: readonly string[] }[] = [
    { phase: 'subcontracted', capabilities: SUBCONTRACTED_CAPABILITIES },
    { phase: 'downstream', capabilities: DOWNSTREAM_CAPABILITIES },
  ];

  for (const { phase, capabilities } of phases) {
    const capabilitiesToHire = capabilities.filter((c) => policyConfig.allowedCapabilities.includes(c));

    for (const capability of capabilitiesToHire) {
      const candidate = await pickCheapestProvider(capability);
      if (!candidate) {
        hires.push({ capability, phase, provider: null, decision: null });
        continue;
      }

      const proposedAction: ProposedAction = {
        kind: 'HIRE',
        capability,
        serviceId: candidate.serviceId,
        priceUsdc: candidate.priceUsdc,
      };

      const decision = evaluate({
        policyConfig,
        mandateState: {
          state: 'ARMED',
          spentUsdc: microsToUsdc(runningSpend),
          armedAt: now,
          replacementsUsed: {},
        },
        allowlist: [{ capability, serviceId: candidate.serviceId, active: true }],
        proposedAction,
        now,
      });

      hires.push({ capability, phase, provider: candidate, decision });

      if (!decision.allow) {
        anyDenials = true;
        continue;
      }

      runningSpend += toMicros(candidate.priceUsdc);
      if (phase === 'subcontracted') subcontractedSpend += toMicros(candidate.priceUsdc);
    }
  }

  return {
    hires,
    projectedSpendIfSubcontractedOnly: microsToUsdc(subcontractedSpend),
    projectedSpendIfDownstreamAlsoProceeds: microsToUsdc(runningSpend),
    anyDenials,
  };
}
