/**
 * Reason-code taxonomy for every allow/deny decision the Policy Engine can produce.
 * These strings are persisted verbatim into ReceiptEntry.reasonCode — never rename
 * without a migration, since old receipts must stay human-readable.
 */
export type ReasonCode =
  | 'ALLOW_WITHIN_BUDGET'
  | 'DENY_MANDATE_NOT_ARMED'
  | 'DENY_CAPABILITY_NOT_ALLOWLISTED'
  | 'DENY_SERVICE_NOT_ALLOWLISTED'
  | 'DENY_PER_ORDER_CAP_EXCEEDED'
  | 'DENY_TOTAL_BUDGET_EXCEEDED'
  | 'DENY_CONTINGENCY_RESERVE_BREACHED'
  | 'DENY_DEADLINE_EXCEEDED'
  | 'DENY_MAX_REPLACEMENTS_EXCEEDED';

export type OutcomeReasonCode =
  | 'OUTCOME_PASS'
  | 'OUTCOME_INSUFFICIENT_PASSING_VERDICTS'
  | 'STOP_CRITICAL_FINDING_PRESENT';

/** Mandate states in which new spend may still be authorized. */
export const ACTIVE_MANDATE_STATES = [
  'ARMED',
  'TRIGGERED',
  'PROCUREMENT_IN_PROGRESS',
  'VALIDATING_DELIVERY',
  'REPLACING_PROVIDER',
  'ACCEPTANCE_EVALUATION',
  'DOWNSTREAM_PROCUREMENT',
] as const;

export interface PolicyConfigInput {
  totalBudgetUsdc: string;
  perOrderCapUsdc: string;
  contingencyUsdc: string;
  allowedCapabilities: string[];
  maxReplacementsPerCapability: number;
  denyIfCriticalFinding: boolean;
  minPassingVerdicts: number;
  deadlineSeconds: number;
}

export interface MandateStateInput {
  state: string;
  spentUsdc: string;
  armedAt: string; // ISO timestamp — the deadline clock's start
  replacementsUsed: Record<string, number>;
}

export type ProposedAction =
  | { kind: 'HIRE'; capability: string; serviceId: string; priceUsdc: string }
  | { kind: 'REPLACE'; capability: string; serviceId: string; priceUsdc: string }
  | { kind: 'DOWNSTREAM_HIRE'; capability: string; serviceId: string; priceUsdc: string };

export interface AllowlistEntryInput {
  capability: string;
  serviceId: string;
  active: boolean;
}

export interface PolicyInput {
  policyConfig: PolicyConfigInput;
  mandateState: MandateStateInput;
  allowlist: AllowlistEntryInput[];
  proposedAction: ProposedAction;
  now: string; // ISO timestamp, always injected — never Date.now() inside the engine
}

export interface PolicyDecision {
  allow: boolean;
  reasonCode: ReasonCode;
  detail: string;
}
