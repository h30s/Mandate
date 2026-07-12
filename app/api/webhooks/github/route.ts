import { NextRequest, NextResponse } from 'next/server';
import { handleGithubWebhook } from '@/trigger/handle-webhook';
import { triggerMandate } from '@/mandate/orchestrator';

// Next.js Route Handlers give raw access to the request body when you avoid
// the built-in .json() parsing helper — required here since the HMAC
// signature must be verified against the exact bytes GitHub sent, not a
// re-serialized copy.
export async function POST(req: NextRequest) {
  const rawBody = Buffer.from(await req.arrayBuffer());

  const result = await handleGithubWebhook(rawBody, {
    signature256: req.headers.get('x-hub-signature-256') ?? undefined,
    eventType: req.headers.get('x-github-event') ?? undefined,
    deliveryId: req.headers.get('x-github-delivery') ?? undefined,
  }, {
    webhookSecret: process.env.GITHUB_WEBHOOK_SECRET ?? '',
    onTriggered: (mandateId) => triggerMandate(mandateId),
  });

  return NextResponse.json({ reason: result.reason }, { status: result.status });
}
