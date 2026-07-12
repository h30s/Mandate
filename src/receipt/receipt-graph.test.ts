import { describe, expect, it } from 'vitest';
import { redactReceiptGraph, type ReceiptGraphExport } from './receipt-graph.js';

function fixture(): ReceiptGraphExport {
  return {
    mandateId: 'mandate_1',
    exportedAt: '2026-07-12T00:00:00.000Z',
    entries: [
      {
        id: 'entry_1',
        sequence: 1,
        entryType: 'ORDER',
        reasonCode: 'ALLOW_WITHIN_BUDGET',
        refOrderId: 'order_1',
        payload: {
          capability: 'security_assessment',
          serviceId: 'svc-123',
          negotiationId: 'neg-456',
          priceUsdc: '1.50',
          detail: 'hired for security assessment',
          nested: { orderId: 'cap-order-789', findings: [{ severity: 'high', description: 'x', serviceId: 'inner-svc' }] },
        },
        createdAt: '2026-07-12T00:00:01.000Z',
      },
    ],
  };
}

describe('redactReceiptGraph', () => {
  it('replaces identity/on-chain-linkable keys at the top level and nested', () => {
    const redacted = redactReceiptGraph(fixture());
    const payload = redacted.entries[0]!.payload as Record<string, unknown>;

    expect(payload.serviceId).toBe('[redacted]');
    expect(payload.negotiationId).toBe('[redacted]');
    const nested = payload.nested as Record<string, unknown>;
    expect(nested.orderId).toBe('[redacted]');
    const finding = (nested.findings as Record<string, unknown>[])[0]!;
    expect(finding.serviceId).toBe('[redacted]');
  });

  it('leaves substance fields — amounts, findings, detail — unchanged', () => {
    const redacted = redactReceiptGraph(fixture());
    const payload = redacted.entries[0]!.payload as Record<string, unknown>;

    expect(payload.priceUsdc).toBe('1.50');
    expect(payload.detail).toBe('hired for security assessment');
    const nested = payload.nested as Record<string, unknown>;
    const finding = (nested.findings as Record<string, unknown>[])[0]!;
    expect(finding.severity).toBe('high');
    expect(finding.description).toBe('x');
  });

  it('leaves entry-level fields (reasonCode, refOrderId, entryType, sequence) untouched', () => {
    const redacted = redactReceiptGraph(fixture());
    const entry = redacted.entries[0]!;

    expect(entry.reasonCode).toBe('ALLOW_WITHIN_BUDGET');
    expect(entry.refOrderId).toBe('order_1');
    expect(entry.entryType).toBe('ORDER');
    expect(entry.sequence).toBe(1);
  });
});
