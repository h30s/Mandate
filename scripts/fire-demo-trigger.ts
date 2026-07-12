import 'dotenv/config';
import { createHmac, randomUUID } from 'node:crypto';

/**
 * Demo/testing convenience: fires a realistic GitHub `release`/`published`
 * webhook payload at a running Mandate instance, signed the same way GitHub
 * itself signs webhooks. Useful for local dev and for M6 volume generation
 * against repos where clicking "Publish release" isn't practical mid-demo —
 * NOT a replacement for wiring a real repo's webhook, which remains the
 * primary, real trigger path documented in the plan.
 *
 * Usage: pnpm demo:fire -- --owner myorg --repo myrepo --tag v1.2.3 [--url http://localhost:3000/api/webhooks/github]
 */
function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg?.startsWith('--')) {
      const key = arg.slice(2);
      const value = argv[i + 1];
      if (value && !value.startsWith('--')) {
        args[key] = value;
        i++;
      } else {
        args[key] = 'true';
      }
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const owner = args.owner;
  const repo = args.repo;
  const tag = args.tag ?? `v0.0.${Date.now() % 1000}`;
  const url = args.url ?? 'http://localhost:3000/api/webhooks/github';
  const secret = args.secret ?? process.env.GITHUB_WEBHOOK_SECRET;

  if (!owner || !repo) {
    console.error('usage: pnpm demo:fire -- --owner <org> --repo <name> [--tag v1.2.3] [--url http://localhost:3000/api/webhooks/github]');
    process.exit(1);
  }
  if (!secret) {
    console.error('GITHUB_WEBHOOK_SECRET is not set — check .env against .env.example');
    process.exit(1);
  }

  const payload = {
    action: 'published',
    release: {
      tag_name: tag,
      name: `Release ${tag}`,
      html_url: `https://github.com/${owner}/${repo}/releases/tag/${tag}`,
      published_at: new Date().toISOString(),
    },
    repository: {
      full_name: `${owner}/${repo}`,
      name: repo,
      owner: { login: owner },
    },
  };

  const rawBody = Buffer.from(JSON.stringify(payload), 'utf-8');
  const signature = `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
  const deliveryId = randomUUID();

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-github-event': 'release',
      'x-github-delivery': deliveryId,
      'x-hub-signature-256': signature,
    },
    body: rawBody,
  });

  const responseBody = await response.json().catch(() => ({}));
  console.log(`[demo:fire] POST ${url} -> ${response.status}`, responseBody);
}

main().catch((err) => {
  console.error('[demo:fire] failed:', err);
  process.exit(1);
});
