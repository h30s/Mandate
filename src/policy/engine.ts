import {
  ACTIVE_MANDATE_STATES,
  type AllowlistEntryInput,
  type OutcomeReasonCode,
  type PolicyDecision,
  type PolicyInput,
} from './rules.js';

/**
 * Deterministic policy gate. Pure, synchronous, zero I/O, zero LLM calls.
 * No LLM output is ever allowed to reach this function's decision path —
 * an LLM may propose a plan upstream, but only this function authorizes spend.
 *
 * Rules are evaluated in a fixed order and the first failure wins, so the
 * returned reason code is always the actual blocking constraint, never
 * ambiguous when multiple constraints happen to be violated at once.
 */
export function evaluate(input: PolicyInput): PolicyDecision {
  const { policyConfig, mandateState, allowlist, proposedAction, now } = input;

  if (!(ACTIVE_MANDATE_STATES as readonly string[]).includes(mandateState.state)) {
    return deny('DENY_MANDATE_NOT_ARMED', `mandate is in state ${mandateState.state}, not active`);
  }

  if (!policyConfig.allowedCapabilities.includes(proposedAction.capability)) {
    return deny(
      'DENY_CAPABILITY_NOT_ALLOWLISTED',
      `capability "${proposedAction.capability}" is not in the mandate's allowed capability list`,
    );
  }

  if (!isServiceAllowlisted(allowlist, proposedAction.capability, proposedAction.serviceId)) {
    return deny(
      'DENY_SERVICE_NOT_ALLOWLISTED',
      `service "${proposedAction.serviceId}" is not an active allowlisted provider for capability "${proposedAction.capability}"`,
    );
  }

  const price = toMicros(proposedAction.priceUsdc);
  const perOrderCap = toMicros(policyConfig.perOrderCapUsdc);
  if (price > perOrderCap) {
    return deny(
      'DENY_PER_ORDER_CAP_EXCEEDED',
      `price ${proposedAction.priceUsdc} USDC exceeds per-order cap ${policyConfig.perOrderCapUsdc} USDC`,
    );
  }

  const spent = toMicros(mandateState.spentUsdc);
  const totalBudget = toMicros(policyConfig.totalBudgetUsdc);
  const contingency = toMicros(policyConfig.contingencyUsdc);
  const availableAfterContingency = totalBudget - contingency;

  if (spent + price > totalBudget) {
    return deny(
      'DENY_TOTAL_BUDGET_EXCEEDED',
      `spending ${proposedAction.priceUsdc} USDC would bring total spend to ${microsToUsdc(spent + price)}, exceeding the ${policyConfig.totalBudgetUsdc} USDC budget`,
    );
  }
  if (spent + price > availableAfterContingency) {
    return deny(
      'DENY_CONTINGENCY_RESERVE_BREACHED',
      `spending ${proposedAction.priceUsdc} USDC would breach the ${policyConfig.contingencyUsdc} USDC contingency reserve`,
    );
  }

  const elapsedSeconds = (Date.parse(now) - Date.parse(mandateState.armedAt)) / 1000;
  if (elapsedSeconds > policyConfig.deadlineSeconds) {
    return deny(
      'DENY_DEADLINE_EXCEEDED',
      `${Math.floor(elapsedSeconds)}s have elapsed since arming, exceeding the ${policyConfig.deadlineSeconds}s deadline`,
    );
  }

  if (proposedAction.kind === 'REPLACE') {
    const used = mandateState.replacementsUsed[proposedAction.capability] ?? 0;
    if (used >= policyConfig.maxReplacementsPerCapability) {
      return deny(
        'DENY_MAX_REPLACEMENTS_EXCEEDED',
        `capability "${proposedAction.capability}" has already used its ${policyConfig.maxReplacementsPerCapability} allowed replacement(s)`,
      );
    }
  }

  return {
    allow: true,
    reasonCode: 'ALLOW_WITHIN_BUDGET',
    detail: `hiring ${proposedAction.serviceId} for ${proposedAction.priceUsdc} USDC is within budget, allowlist, and deadline constraints`,
  };
}

function isServiceAllowlisted(
  allowlist: AllowlistEntryInput[],
  capability: string,
  serviceId: string,
): boolean {
  return allowlist.some((e) => e.active && e.capability === capability && e.serviceId === serviceId);
}

function deny(reasonCode: PolicyDecision['reasonCode'], detail: string): PolicyDecision {
  return { allow: false, reasonCode, detail };
}

/** Converts a decimal USDC string to integer micro-USDC (1e6) to avoid float comparison bugs. */
export function toMicros(usdc: string): bigint {
  const [wholePart = '0', frac = ''] = usdc.split('.');
  const paddedFrac = (frac + '000000').slice(0, 6);
  const sign = wholePart.startsWith('-') ? -1n : 1n;
  const wholeAbs = wholePart.replace('-', '') || '0';
  return sign * (BigInt(wholeAbs) * 1_000_000n + BigInt(paddedFrac || '0'));
}

export function microsToUsdc(micros: bigint): string {
  const negative = micros < 0n;
  const abs = negative ? -micros : micros;
  const whole = abs / 1_000_000n;
  const frac = (abs % 1_000_000n).toString().padStart(6, '0');
  return `${negative ? '-' : ''}${whole}.${frac}`;
}

// --- Outcome Gate --------------------------------------------------------

export interface DeliveryVerdict {
  capability: string;
  validationOutcome: 'PASS' | 'FAIL' | 'REPLACED';
  criticalFindingPresent?: boolean;
}

export interface OutcomeGateInput {
  deliveries: DeliveryVerdict[];
  requiredCapabilities: string[];
  minPassingVerdicts: number;
  denyIfCriticalFinding: boolean;
}

export interface OutcomeGateDecision {
  pass: boolean;
  reasonCode: OutcomeReasonCode;
  detail: string;
  blockingCapability?: string;
}

/**
 * Deterministic acceptance evaluation. Only reads already schema-validated
 * delivery content (never raw model output) — see PRD Section 8's hard
 * boundary between model-assisted discovery and deterministic authorization.
 */
export function evaluateOutcomeGate(input: OutcomeGateInput): OutcomeGateDecision {
  const { deliveries, requiredCapabilities, minPassingVerdicts, denyIfCriticalFinding } = input;

  if (denyIfCriticalFinding) {
    const criticalDelivery = deliveries.find((d) => d.criticalFindingPresent);
    if (criticalDelivery) {
      return {
        pass: false,
        reasonCode: 'STOP_CRITICAL_FINDING_PRESENT',
        detail: `capability "${criticalDelivery.capability}" reported a critical finding; downstream procurement is blocked`,
        blockingCapability: criticalDelivery.capability,
      };
    }
  }

  const passingCount = deliveries.filter((d) => d.validationOutcome === 'PASS').length;
  const requiredCapabilitiesPassing = requiredCapabilities.every((cap) =>
    deliveries.some((d) => d.capability === cap && d.validationOutcome === 'PASS'),
  );

  if (passingCount < minPassingVerdicts || !requiredCapabilitiesPassing) {
    return {
      pass: false,
      reasonCode: 'OUTCOME_INSUFFICIENT_PASSING_VERDICTS',
      detail: `${passingCount} of ${deliveries.length} deliveries passed; ${minPassingVerdicts} required (and every required capability must be among them)`,
    };
  }

  return {
    pass: true,
    reasonCode: 'OUTCOME_PASS',
    detail: `${passingCount} deliveries passed, meeting the acceptance policy; downstream procurement authorized`,
  };
}
