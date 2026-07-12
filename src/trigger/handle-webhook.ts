import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { appendReceiptEntry } from '../receipt/receipt-graph.js';
import { classifyReleaseEvent, verifyGithubSignature } from './github-webhook.js';

export interface GithubWebhookHeaders {
  signature256?: string;
  eventType?: string;
  deliveryId?: string;
}

export type WebhookResult =
  | { status: 202; reason: string; triggeredMandateId?: string }
  | { status: 400; reason: string }
  | { status: 401; reason: string }
  | { status: 409; reason: string };

export interface HandleWebhookDeps {
  webhookSecret: string;
  /** Invoked once a matching ARMED mandate transitions to TRIGGERED — wires into the orchestrator (built in M4). */
  onTriggered?: (mandateId: string, triggerEventId: string) => Promise<void> | void;
}

/**
 * Full GitHub release-webhook handling pipeline, in the order PRD Section 5
 * requires: persist raw payload first (evidence-by-default, and the DB
 * unique constraint IS the replay-nonce dedup) -> verify signature on raw
 * bytes -> filter to release/published -> match against an ARMED mandate's
 * watched repo -> hand off to orchestration.
 */
export async function handleGithubWebhook(
  rawBody: Buffer,
  headers: GithubWebhookHeaders,
  deps: HandleWebhookDeps,
): Promise<WebhookResult> {
  if (!headers.deliveryId) {
    return { status: 400, reason: 'missing X-GitHub-Delivery header' };
  }

  const signatureValid = verifyGithubSignature(rawBody, deps.webhookSecret, headers.signature256);

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    payload = null;
  }

  let triggerEvent;
  try {
    triggerEvent = await prisma.triggerEvent.create({
      data: {
        provider: 'github',
        deliveryId: headers.deliveryId,
        eventType: headers.eventType ?? 'unknown',
        action: (payload as { action?: string } | null)?.action,
        signatureValid,
        rawPayload: (payload ?? {}) as Prisma.InputJsonValue,
        headers: headers as unknown as Prisma.InputJsonValue,
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return { status: 409, reason: `duplicate delivery ${headers.deliveryId}, already processed` };
    }
    throw err;
  }

  if (!signatureValid) {
    return { status: 401, reason: 'signature validation failed' };
  }

  const classification = classifyReleaseEvent(headers.eventType, payload);
  if (!classification.isPublishedRelease) {
    return { status: 202, reason: 'event persisted but is not a release-published event; no action taken' };
  }

  const armedMandate = await prisma.mandate.findFirst({
    where: {
      repoOwner: classification.repoOwner,
      repoName: classification.repoName,
      state: 'ARMED',
    },
  });

  if (!armedMandate) {
    return {
      status: 202,
      reason: `release persisted for ${classification.repoOwner}/${classification.repoName} but no ARMED mandate watches this repo`,
    };
  }

  await prisma.$transaction([
    prisma.mandate.update({ where: { id: armedMandate.id }, data: { state: 'TRIGGERED' } }),
    prisma.triggerEvent.update({ where: { id: triggerEvent.id }, data: { mandateId: armedMandate.id, processedAt: new Date() } }),
  ]);

  await appendReceiptEntry({
    mandateId: armedMandate.id,
    entryType: 'TRIGGER',
    payload: {
      triggerEventId: triggerEvent.id,
      repo: `${classification.repoOwner}/${classification.repoName}`,
      deliveryId: headers.deliveryId,
    },
  });

  await deps.onTriggered?.(armedMandate.id, triggerEvent.id);

  return { status: 202, reason: 'trigger verified and mandate moved to TRIGGERED', triggeredMandateId: armedMandate.id };
}
