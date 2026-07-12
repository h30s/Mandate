import type { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';

export type ReceiptEntryType =
  | 'TRIGGER'
  | 'DECISION'
  | 'ORDER'
  | 'PAYMENT'
  | 'DELIVERY'
  | 'REPLACEMENT'
  | 'OUTCOME'
  | 'CONTROL';

export interface AppendReceiptEntryInput {
  mandateId: string;
  entryType: ReceiptEntryType;
  reasonCode?: string;
  refOrderId?: string;
  payload: Record<string, unknown>;
}

/**
 * Appends one entry to a mandate's receipt graph. Sequence numbers are
 * assigned by taking the current max + 1 inside the same transaction that
 * inserts the row, so concurrent writers (webhook handler + WS event
 * handlers + reconciliation sweep) never race on sequence assignment.
 *
 * This table is intentionally append-only: no code path anywhere in this
 * codebase should ever UPDATE or DELETE a ReceiptEntry row. Enforce this for
 * real at the database role level (see prisma/migrations README) in addition
 * to this discipline.
 */
export async function appendReceiptEntry(input: AppendReceiptEntryInput) {
  return prisma.$transaction(async (tx) => {
    const last = await tx.receiptEntry.findFirst({
      where: { mandateId: input.mandateId },
      orderBy: { sequence: 'desc' },
      select: { sequence: true },
    });
    const sequence = (last?.sequence ?? 0) + 1;

    return tx.receiptEntry.create({
      data: {
        mandateId: input.mandateId,
        sequence,
        entryType: input.entryType,
        reasonCode: input.reasonCode,
        refOrderId: input.refOrderId,
        payloadJson: input.payload as Prisma.InputJsonValue,
      },
    });
  });
}

export interface ReceiptGraphNode {
  id: string;
  sequence: number;
  entryType: ReceiptEntryType;
  reasonCode: string | null;
  refOrderId: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface ReceiptGraphExport {
  mandateId: string;
  exportedAt: string;
  entries: ReceiptGraphNode[];
}

const REDACTED_KEYS = new Set([
  'serviceId',
  'negotiationId',
  'orderId',
  'capOrderId',
  'capNegotiationId',
  'providerAgentId',
  'createTxHash',
  'payTxHash',
  'deliverTxHash',
  'rejectTxHash',
  'clearTxHash',
  'txHash',
  'txHashes',
]);

function redactValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, REDACTED_KEYS.has(k) ? '[redacted]' : redactValue(v)]),
    );
  }
  return value;
}

/**
 * Same graph as exportReceiptGraph, with identity/on-chain-linkable fields
 * stripped from every entry's payload. USDC amounts, findings, verdicts,
 * reason codes, and detail strings are left intact — those are the substance
 * of the audit trail a public share link is meant to prove.
 */
export function redactReceiptGraph(graph: ReceiptGraphExport): ReceiptGraphExport {
  return { ...graph, entries: graph.entries.map((e) => ({ ...e, payload: redactValue(e.payload) as Record<string, unknown> })) };
}

export interface ReceiptGraphWireExport {
  mandateId: string;
  exportedAt: string;
  entries: string[];
}

/**
 * CAP's registered Deliverable schema for release_mandate.v1 only supports
 * scalar array item types (string/number/boolean) — no nested object — so
 * `entries` is declared as "array of string" on the listing. Each entry is
 * JSON-stringified here so the delivered payload actually matches that
 * schema; the requester JSON.parses each string back into a
 * ReceiptGraphNode. Only used at the CAP delivery boundary — every in-app
 * reader (receipts page, share page) keeps using ReceiptGraphExport's real
 * object shape.
 */
export function toWireReceiptGraph(graph: ReceiptGraphExport): ReceiptGraphWireExport {
  return {
    mandateId: graph.mandateId,
    exportedAt: graph.exportedAt,
    entries: graph.entries.map((e) => JSON.stringify(e)),
  };
}

/** Full, reconstructable receipt graph for one mandate, ordered by sequence. */
export async function exportReceiptGraph(mandateId: string): Promise<ReceiptGraphExport> {
  const entries = await prisma.receiptEntry.findMany({
    where: { mandateId },
    orderBy: { sequence: 'asc' },
  });

  return {
    mandateId,
    exportedAt: new Date().toISOString(),
    entries: entries.map((e) => ({
      id: e.id,
      sequence: e.sequence,
      entryType: e.entryType as ReceiptEntryType,
      reasonCode: e.reasonCode,
      refOrderId: e.refOrderId,
      payload: e.payloadJson as Record<string, unknown>,
      createdAt: e.createdAt.toISOString(),
    })),
  };
}
