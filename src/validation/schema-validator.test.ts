import { describe, expect, it } from 'vitest';
import { validateDelivery, isKnownCapability, listKnownCapabilities } from './schema-validator.js';

describe('validateDelivery', () => {
  it('accepts a well-formed security assessment', () => {
    const result = validateDelivery('security_assessment', {
      capability: 'security_assessment',
      verdict: 'PASS',
      summary: 'No issues found.',
      findings: [],
    });
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('rejects a delivery missing required fields', () => {
    const result = validateDelivery('security_assessment', { summary: 'incomplete' });
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('rejects a delivery with the wrong capability const', () => {
    const result = validateDelivery('security_assessment', {
      capability: 'repo_quality_assessment',
      verdict: 'PASS',
      summary: 'wrong capability tag',
      findings: [],
    });
    expect(result.valid).toBe(false);
  });

  it('rejects an unknown finding severity', () => {
    const result = validateDelivery('repo_quality_assessment', {
      capability: 'repo_quality_assessment',
      verdict: 'FAIL',
      summary: 'bad severity enum',
      findings: [{ severity: 'catastrophic', description: 'not a real level' }],
    });
    expect(result.valid).toBe(false);
  });

  it('accepts a well-formed release readiness review with findings', () => {
    const result = validateDelivery('release_readiness_review', {
      capability: 'release_readiness_review',
      verdict: 'FAIL',
      summary: 'blocking issue found',
      findings: [{ severity: 'critical', description: 'missing changelog', location: 'CHANGELOG.md' }],
    });
    expect(result.valid).toBe(true);
  });

  it('throws for a capability with no registered schema', () => {
    expect(() => validateDelivery('not_a_real_capability', {})).toThrow();
  });

  it('reports known capabilities', () => {
    expect(isKnownCapability('security_assessment')).toBe(true);
    expect(isKnownCapability('not_a_real_capability')).toBe(false);
    expect(listKnownCapabilities()).toEqual(
      expect.arrayContaining(['security_assessment', 'repo_quality_assessment', 'release_readiness_review']),
    );
  });
});
