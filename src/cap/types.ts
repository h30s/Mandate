/** Stable internal shape the rest of the codebase depends on — decoupled from raw CAP SDK types so SDK lifecycle quirks never leak into business logic. */
export interface HireRequest {
  /** Our own Order.id, already inserted with idempotencyKey before this call. */
  ourOrderId: string;
  serviceId: string;
  requirements?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  fundAmountUsdc?: string;
}

export type JobStatus =
  | 'negotiating'
  | 'created'
  | 'paid'
  | 'delivering'
  | 'completed'
  | 'rejected'
  | 'expired'
  | 'failed';

export interface JobResult {
  ourOrderId: string;
  capNegotiationId?: string;
  capOrderId?: string;
  status: JobStatus;
  txHashes: { create?: string; pay?: string; deliver?: string; reject?: string; clear?: string };
  error?: { code: string; reason: string; message: string };
}

export interface FetchedDelivery {
  deliverableType: 'text' | 'schema';
  content: unknown;
  contentHash: string;
  capDeliveryId: string;
  capStatus: string;
}

export interface RawCapEvent {
  type: string;
  negotiationId?: string;
  orderId?: string;
  requesterAgentId?: string;
  providerAgentId?: string;
  serviceId?: string;
  status?: string;
  reason?: string;
  raw: Record<string, unknown>;
}

export interface EventHandlers {
  onNegotiationCreated?(e: RawCapEvent): Promise<void>;
  onNegotiationRejected?(e: RawCapEvent): Promise<void>;
  onNegotiationExpired?(e: RawCapEvent): Promise<void>;
  onOrderCreated?(e: RawCapEvent): Promise<void>;
  onOrderPaid?(e: RawCapEvent): Promise<void>;
  onOrderCompleted?(e: RawCapEvent): Promise<void>;
  onOrderRejected?(e: RawCapEvent): Promise<void>;
  onOrderExpired?(e: RawCapEvent): Promise<void>;
}
