import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Verifies a GitHub webhook's HMAC-SHA256 signature against the raw,
 * unparsed request body bytes. Must run on raw bytes — re-serializing
 * JSON before computing the HMAC is a classic bug that silently breaks
 * signature validation because whitespace/key-order can differ from
 * what GitHub actually signed.
 */
export function verifyGithubSignature(rawBody: Buffer, secret: string, signatureHeader: string | undefined): boolean {
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;

  const expectedHex = createHmac('sha256', secret).update(rawBody).digest('hex');
  const expected = Buffer.from(`sha256=${expectedHex}`, 'utf8');
  const actual = Buffer.from(signatureHeader, 'utf8');

  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

export interface GithubReleasePayload {
  action: string;
  repository: { full_name: string; owner: { login: string }; name: string };
  release: { id: number; tag_name: string; name: string | null; html_url: string; draft: boolean; prerelease: boolean };
}

export interface ReleaseClassification {
  isPublishedRelease: boolean;
  repoOwner?: string;
  repoName?: string;
}

/** Pure classification of whether a parsed payload is a "release published" event, and for which repo. */
export function classifyReleaseEvent(eventType: string | undefined, payload: unknown): ReleaseClassification {
  if (eventType !== 'release') return { isPublishedRelease: false };
  const p = payload as Partial<GithubReleasePayload>;
  if (p?.action !== 'published' || !p.repository) return { isPublishedRelease: false };
  return {
    isPublishedRelease: true,
    repoOwner: p.repository.owner?.login,
    repoName: p.repository.name,
  };
}
