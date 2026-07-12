import { describe, expect, it } from 'vitest';
import { evaluate, evaluateOutcomeGate } from './engine.js';
import type { PolicyInput } from './rules.js';

function basePolicyConfig(overrides: Partial<PolicyInput['policyConfig']> = {}): PolicyInput['policyConfig'] {
  return {
    totalBudgetUsdc: '10.00',
    perOrderCapUsdc: '3.00',
    contingencyUsdc: '1.00',
    allowedCapabilities: ['security_assessment', 'repo_quality'],
    maxReplacementsPerCapability: 1,
    denyIfCriticalFinding: true,
    minPassingVerdicts: 2,
    deadlineSeconds: 3600,
    ...overrides,
  };
}

function baseInput(overrides: Partial<PolicyInput> = {}): PolicyInput {
  return {
    policyConfig: basePolicyConfig(),
    mandateState: {
      state: 'ARMED',
      spentUsdc: '0.00',
      armedAt: '2026-07-11T00:00:00.000Z',
      replacementsUsed: {},
    },
    allowlist: [{ capability: 'security_assessment', serviceId: 'svc-123', active: true }],
    proposedAction: { kind: 'HIRE', capability: 'security_assessment', serviceId: 'svc-123', priceUsdc: '2.00' },
    now: '2026-07-11T00:10:00.000Z',
    ...overrides,
  };
}

describe('Policy Engine — evaluate()', () => {
  it('allows a hire within budget, allowlist, and deadline', () => {
    const decision = evaluate(baseInput());
    expect(decision.allow).toBe(true);
    expect(decision.reasonCode).toBe('ALLOW_WITHIN_BUDGET');
  });

  it('denies when the mandate is not in an active state', () => {
    const decision = evaluate(baseInput({ mandateState: { ...baseInput().mandateState, state: 'PAUSED' } }));
    expect(decision.allow).toBe(false);
    expect(decision.reasonCode).toBe('DENY_MANDATE_NOT_ARMED');
  });

  it('denies a capability not in the allowlist', () => {
    const decision = evaluate(
      baseInput({ proposedAction: { kind: 'HIRE', capability: 'launch_package', serviceId: 'svc-123', priceUsdc: '2.00' } }),
    );
    expect(decision.reasonCode).toBe('DENY_CAPABILITY_NOT_ALLOWLISTED');
  });

  it('denies a serviceId not on the provider allowlist for that capability', () => {
    const decision = evaluate(
      baseInput({ proposedAction: { kind: 'HIRE', capability: 'security_assessment', serviceId: 'svc-unknown', priceUsdc: '2.00' } }),
    );
    expect(decision.reasonCode).toBe('DENY_SERVICE_NOT_ALLOWLISTED');
  });

  it('denies a serviceId that is allowlisted but inactive', () => {
    const decision = evaluate(
      baseInput({ allowlist: [{ capability: 'security_assessment', serviceId: 'svc-123', active: false }] }),
    );
    expect(decision.reasonCode).toBe('DENY_SERVICE_NOT_ALLOWLISTED');
  });

  it('allows a price exactly equal to the per-order cap (boundary)', () => {
    const decision = evaluate(
      baseInput({ proposedAction: { kind: 'HIRE', capability: 'security_assessment', serviceId: 'svc-123', priceUsdc: '3.00' } }),
    );
    expect(decision.allow).toBe(true);
  });

  it('denies a price one cent over the per-order cap (boundary)', () => {
    const decision = evaluate(
      baseInput({ proposedAction: { kind: 'HIRE', capability: 'security_assessment', serviceId: 'svc-123', priceUsdc: '3.01' } }),
    );
    expect(decision.reasonCode).toBe('DENY_PER_ORDER_CAP_EXCEEDED');
  });

  it('allows spend that exactly exhausts budget minus contingency (boundary)', () => {
    // budget 10, contingency 1 -> available 9. spent 7 + price 2 = 9 exactly.
    const decision = evaluate(
      baseInput({
        mandateState: { state: 'ARMED', spentUsdc: '7.00', armedAt: '2026-07-11T00:00:00.000Z', replacementsUsed: {} },
        proposedAction: { kind: 'HIRE', capability: 'security_assessment', serviceId: 'svc-123', priceUsdc: '2.00' },
      }),
    );
    expect(decision.allow).toBe(true);
  });

  it('denies spend that breaches the contingency reserve by one cent (boundary)', () => {
    const decision = evaluate(
      baseInput({
        mandateState: { state: 'ARMED', spentUsdc: '7.00', armedAt: '2026-07-11T00:00:00.000Z', replacementsUsed: {} },
        proposedAction: { kind: 'HIRE', capability: 'security_assessment', serviceId: 'svc-123', priceUsdc: '2.01' },
      }),
    );
    expect(decision.reasonCode).toBe('DENY_CONTINGENCY_RESERVE_BREACHED');
  });

  it('denies spend that would exceed total budget outright', () => {
    const decision = evaluate(
      baseInput({
        policyConfig: basePolicyConfig({ contingencyUsdc: '0.00', perOrderCapUsdc: '20.00' }),
        mandateState: { state: 'ARMED', spentUsdc: '9.00', armedAt: '2026-07-11T00:00:00.000Z', replacementsUsed: {} },
        proposedAction: { kind: 'HIRE', capability: 'security_assessment', serviceId: 'svc-123', priceUsdc: '2.00' },
      }),
    );
    expect(decision.reasonCode).toBe('DENY_TOTAL_BUDGET_EXCEEDED');
  });

  it('allows exactly at the deadline boundary', () => {
    const decision = evaluate(
      baseInput({
        policyConfig: basePolicyConfig({ deadlineSeconds: 600 }),
        mandateState: { state: 'ARMED', spentUsdc: '0.00', armedAt: '2026-07-11T00:00:00.000Z', replacementsUsed: {} },
        now: '2026-07-11T00:10:00.000Z', // exactly 600s later
      }),
    );
    expect(decision.allow).toBe(true);
  });

  it('denies one second past the deadline', () => {
    const decision = evaluate(
      baseInput({
        policyConfig: basePolicyConfig({ deadlineSeconds: 600 }),
        mandateState: { state: 'ARMED', spentUsdc: '0.00', armedAt: '2026-07-11T00:00:00.000Z', replacementsUsed: {} },
        now: '2026-07-11T00:10:01.000Z',
      }),
    );
    expect(decision.reasonCode).toBe('DENY_DEADLINE_EXCEEDED');
  });

  it('allows a replacement when under the max-replacements cap', () => {
    const decision = evaluate(
      baseInput({
        proposedAction: { kind: 'REPLACE', capability: 'security_assessment', serviceId: 'svc-123', priceUsdc: '2.00' },
        mandateState: { state: 'REPLACING_PROVIDER', spentUsdc: '0.00', armedAt: '2026-07-11T00:00:00.000Z', replacementsUsed: { security_assessment: 0 } },
      }),
    );
    expect(decision.allow).toBe(true);
  });

  it('denies a replacement once the max-replacements cap is reached', () => {
    const decision = evaluate(
      baseInput({
        proposedAction: { kind: 'REPLACE', capability: 'security_assessment', serviceId: 'svc-123', priceUsdc: '2.00' },
        mandateState: { state: 'REPLACING_PROVIDER', spentUsdc: '0.00', armedAt: '2026-07-11T00:00:00.000Z', replacementsUsed: { security_assessment: 1 } },
      }),
    );
    expect(decision.reasonCode).toBe('DENY_MAX_REPLACEMENTS_EXCEEDED');
  });

  it('never mutates its inputs', () => {
    const input = baseInput();
    const snapshot = JSON.stringify(input);
    evaluate(input);
    expect(JSON.stringify(input)).toBe(snapshot);
  });
});

describe('Outcome Gate — evaluateOutcomeGate()', () => {
  it('passes when enough deliveries pass and no critical finding is present', () => {
    const decision = evaluateOutcomeGate({
      deliveries: [
        { capability: 'security_assessment', validationOutcome: 'PASS' },
        { capability: 'repo_quality', validationOutcome: 'PASS' },
      ],
      requiredCapabilities: ['security_assessment', 'repo_quality'],
      minPassingVerdicts: 2,
      denyIfCriticalFinding: true,
    });
    expect(decision.pass).toBe(true);
    expect(decision.reasonCode).toBe('OUTCOME_PASS');
  });

  it('blocks on a critical finding even if enough deliveries otherwise pass', () => {
    const decision = evaluateOutcomeGate({
      deliveries: [
        { capability: 'security_assessment', validationOutcome: 'PASS', criticalFindingPresent: true },
        { capability: 'repo_quality', validationOutcome: 'PASS' },
      ],
      requiredCapabilities: ['security_assessment', 'repo_quality'],
      minPassingVerdicts: 2,
      denyIfCriticalFinding: true,
    });
    expect(decision.pass).toBe(false);
    expect(decision.reasonCode).toBe('STOP_CRITICAL_FINDING_PRESENT');
    expect(decision.blockingCapability).toBe('security_assessment');
  });

  it('fails when fewer than the minimum passing verdicts are present', () => {
    const decision = evaluateOutcomeGate({
      deliveries: [{ capability: 'security_assessment', validationOutcome: 'PASS' }],
      requiredCapabilities: ['security_assessment', 'repo_quality'],
      minPassingVerdicts: 2,
      denyIfCriticalFinding: true,
    });
    expect(decision.pass).toBe(false);
    expect(decision.reasonCode).toBe('OUTCOME_INSUFFICIENT_PASSING_VERDICTS');
  });

  it('fails when a required capability did not pass, even if the count is sufficient', () => {
    const decision = evaluateOutcomeGate({
      deliveries: [
        { capability: 'security_assessment', validationOutcome: 'PASS' },
        { capability: 'security_assessment', validationOutcome: 'PASS' },
      ],
      requiredCapabilities: ['security_assessment', 'repo_quality'],
      minPassingVerdicts: 2,
      denyIfCriticalFinding: true,
    });
    expect(decision.pass).toBe(false);
    expect(decision.reasonCode).toBe('OUTCOME_INSUFFICIENT_PASSING_VERDICTS');
  });
});
