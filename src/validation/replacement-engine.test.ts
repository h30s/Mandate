import { describe, expect, it } from 'vitest';
import { decideReplacement } from './replacement-engine.js';

describe('decideReplacement', () => {
  it('allows a replacement under the cap', () => {
    const result = decideReplacement({ capability: 'security_assessment', existingReplacementCount: 0, maxReplacementsPerCapability: 1 });
    expect(result).toEqual({ allowed: true });
  });

  it('denies a replacement at the cap', () => {
    const result = decideReplacement({ capability: 'security_assessment', existingReplacementCount: 1, maxReplacementsPerCapability: 1 });
    expect(result).toEqual({ allowed: false, reasonCode: 'DENY_MAX_REPLACEMENTS_EXCEEDED' });
  });

  it('denies a replacement over the cap', () => {
    const result = decideReplacement({ capability: 'security_assessment', existingReplacementCount: 3, maxReplacementsPerCapability: 1 });
    expect(result.allowed).toBe(false);
  });
});
