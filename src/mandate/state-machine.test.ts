import { describe, expect, it } from 'vitest';
import { assertTransition, canTransition, isTerminalState, type MandateState } from './state-machine.js';

describe('state machine', () => {
  it('allows the documented happy path', () => {
    const path: Parameters<typeof canTransition>[] = [
      ['DRAFT', 'VALIDATING'],
      ['VALIDATING', 'ARMED'],
      ['ARMED', 'TRIGGERED'],
      ['TRIGGERED', 'PROCUREMENT_IN_PROGRESS'],
      ['PROCUREMENT_IN_PROGRESS', 'VALIDATING_DELIVERY'],
      ['VALIDATING_DELIVERY', 'ACCEPTANCE_EVALUATION'],
      ['ACCEPTANCE_EVALUATION', 'DOWNSTREAM_PROCUREMENT'],
      ['DOWNSTREAM_PROCUREMENT', 'COMPLETE'],
    ];
    for (const [from, to] of path) {
      expect(canTransition(from, to)).toBe(true);
    }
  });

  it('allows the replacement loop back to VALIDATING_DELIVERY', () => {
    expect(canTransition('VALIDATING_DELIVERY', 'REPLACING_PROVIDER')).toBe(true);
    expect(canTransition('REPLACING_PROVIDER', 'VALIDATING_DELIVERY')).toBe(true);
  });

  it('allows any active state to fall to SAFE_STOP', () => {
    expect(canTransition('PROCUREMENT_IN_PROGRESS', 'SAFE_STOP')).toBe(true);
    expect(canTransition('ACCEPTANCE_EVALUATION', 'SAFE_STOP')).toBe(true);
  });

  it('rejects skipping states', () => {
    expect(canTransition('DRAFT', 'ARMED')).toBe(false);
    expect(canTransition('ARMED', 'COMPLETE')).toBe(false);
  });

  it('treats COMPLETE, SAFE_STOP, and REVOKED as terminal with no outbound transitions except REVOKED escape', () => {
    expect(canTransition('COMPLETE', 'ARMED')).toBe(false);
    expect(canTransition('SAFE_STOP', 'REVOKED')).toBe(true);
    expect(canTransition('REVOKED', 'ARMED')).toBe(false);
  });

  it('assertTransition throws on an illegal transition', () => {
    expect(() => assertTransition('DRAFT', 'COMPLETE')).toThrow(/illegal mandate state transition/);
  });

  it('assertTransition does not throw on a legal transition', () => {
    expect(() => assertTransition('DRAFT', 'VALIDATING')).not.toThrow();
  });

  it('allows the pause/resume loop, only from ARMED', () => {
    expect(canTransition('ARMED', 'PAUSED')).toBe(true);
    expect(canTransition('PAUSED', 'ARMED')).toBe(true);
    expect(canTransition('TRIGGERED', 'PAUSED')).toBe(false);
    expect(canTransition('PROCUREMENT_IN_PROGRESS', 'PAUSED')).toBe(false);
  });

  it('allows revoke from every non-terminal state', () => {
    const nonTerminal: MandateState[] = [
      'DRAFT',
      'VALIDATING',
      'ARMED',
      'TRIGGERED',
      'PROCUREMENT_IN_PROGRESS',
      'VALIDATING_DELIVERY',
      'REPLACING_PROVIDER',
      'ACCEPTANCE_EVALUATION',
      'DOWNSTREAM_PROCUREMENT',
      'SAFE_STOP',
      'PAUSED',
    ];
    for (const state of nonTerminal) {
      expect(canTransition(state, 'REVOKED')).toBe(true);
    }
    expect(canTransition('COMPLETE', 'REVOKED')).toBe(false);
    expect(canTransition('REVOKED', 'REVOKED')).toBe(false);
  });

  it('identifies terminal states', () => {
    expect(isTerminalState('COMPLETE')).toBe(true);
    expect(isTerminalState('SAFE_STOP')).toBe(true);
    expect(isTerminalState('REVOKED')).toBe(true);
    expect(isTerminalState('ARMED')).toBe(false);
  });
});
