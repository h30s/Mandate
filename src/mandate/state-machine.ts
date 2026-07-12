export type MandateState =
  | 'DRAFT'
  | 'VALIDATING'
  | 'ARMED'
  | 'TRIGGERED'
  | 'PROCUREMENT_IN_PROGRESS'
  | 'VALIDATING_DELIVERY'
  | 'REPLACING_PROVIDER'
  | 'ACCEPTANCE_EVALUATION'
  | 'DOWNSTREAM_PROCUREMENT'
  | 'COMPLETE'
  | 'SAFE_STOP'
  | 'PAUSED'
  | 'REVOKED';

/**
 * Explicit allowed-transition table (PRD Section 7's state machine). Any
 * transition not listed here is a bug, not a soft warning — callers should
 * treat a false return from canTransition as a reason to halt, not retry.
 */
const TRANSITIONS: Record<MandateState, MandateState[]> = {
  DRAFT: ['VALIDATING', 'REVOKED'],
  VALIDATING: ['ARMED', 'SAFE_STOP', 'REVOKED'],
  ARMED: ['TRIGGERED', 'PAUSED', 'REVOKED'],
  TRIGGERED: ['PROCUREMENT_IN_PROGRESS', 'SAFE_STOP', 'REVOKED'],
  PROCUREMENT_IN_PROGRESS: ['VALIDATING_DELIVERY', 'SAFE_STOP', 'REVOKED'],
  VALIDATING_DELIVERY: ['REPLACING_PROVIDER', 'ACCEPTANCE_EVALUATION', 'SAFE_STOP', 'REVOKED'],
  REPLACING_PROVIDER: ['VALIDATING_DELIVERY', 'SAFE_STOP', 'REVOKED'],
  ACCEPTANCE_EVALUATION: ['DOWNSTREAM_PROCUREMENT', 'SAFE_STOP', 'REVOKED'],
  DOWNSTREAM_PROCUREMENT: ['COMPLETE', 'SAFE_STOP', 'REVOKED'],
  COMPLETE: [],
  SAFE_STOP: ['REVOKED'],
  PAUSED: ['ARMED', 'REVOKED'],
  REVOKED: [],
};

export function canTransition(from: MandateState, to: MandateState): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: MandateState, to: MandateState): void {
  if (!canTransition(from, to)) {
    throw new Error(`illegal mandate state transition: ${from} -> ${to}`);
  }
}

/** States in which the mandate is still doing something — used to decide whether a worker sweep should keep polling it. */
export function isTerminalState(state: MandateState): boolean {
  return state === 'COMPLETE' || state === 'SAFE_STOP' || state === 'REVOKED';
}
