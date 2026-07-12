import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { classifyReleaseEvent, verifyGithubSignature } from './github-webhook.js';

const SECRET = 'test-webhook-secret';

function sign(body: string, secret = SECRET): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

describe('verifyGithubSignature', () => {
  it('accepts a correctly signed body', () => {
    const body = Buffer.from(JSON.stringify({ hello: 'world' }));
    expect(verifyGithubSignature(body, SECRET, sign(body.toString()))).toBe(true);
  });

  it('rejects a body signed with the wrong secret', () => {
    const body = Buffer.from(JSON.stringify({ hello: 'world' }));
    expect(verifyGithubSignature(body, SECRET, sign(body.toString(), 'wrong-secret'))).toBe(false);
  });

  it('rejects a tampered body even if the original signature is present', () => {
    const original = Buffer.from(JSON.stringify({ hello: 'world' }));
    const signature = sign(original.toString());
    const tampered = Buffer.from(JSON.stringify({ hello: 'tampered' }));
    expect(verifyGithubSignature(tampered, SECRET, signature)).toBe(false);
  });

  it('rejects a missing signature header', () => {
    const body = Buffer.from('{}');
    expect(verifyGithubSignature(body, SECRET, undefined)).toBe(false);
  });

  it('rejects a malformed signature header without the sha256= prefix', () => {
    const body = Buffer.from('{}');
    const rawHex = createHmac('sha256', SECRET).update(body).digest('hex');
    expect(verifyGithubSignature(body, SECRET, rawHex)).toBe(false);
  });
});

describe('classifyReleaseEvent', () => {
  it('classifies a published release event on the correct repo', () => {
    const result = classifyReleaseEvent('release', {
      action: 'published',
      repository: { full_name: 'acme/widgets', owner: { login: 'acme' }, name: 'widgets' },
      release: { id: 1, tag_name: 'v1.0.0', name: 'v1.0.0', html_url: '', draft: false, prerelease: false },
    });
    expect(result).toEqual({ isPublishedRelease: true, repoOwner: 'acme', repoName: 'widgets' });
  });

  it('rejects a non-release event type', () => {
    const result = classifyReleaseEvent('push', { action: 'published' });
    expect(result.isPublishedRelease).toBe(false);
  });

  it('rejects a release event that is not "published" (e.g. "created" as a draft)', () => {
    const result = classifyReleaseEvent('release', {
      action: 'created',
      repository: { full_name: 'acme/widgets', owner: { login: 'acme' }, name: 'widgets' },
    });
    expect(result.isPublishedRelease).toBe(false);
  });

  it('rejects a malformed payload missing repository', () => {
    const result = classifyReleaseEvent('release', { action: 'published' });
    expect(result.isPublishedRelease).toBe(false);
  });
});
