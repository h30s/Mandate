/**
 * In-memory fake of the exact Prisma call shapes orchestrator.ts (and its
 * transitive dependencies: receipt-graph, replacement-engine, provider-allowlist)
 * use. Not a general query engine — scoped narrowly to real usage so it stays
 * trustworthy without pulling in a real Postgres for tests.
 */

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${idCounter}`;
}

export interface FakeMandateRow {
  id: string;
  name: string;
  repoOwner: string;
  repoName: string;
  state: string;
  totalBudgetUsdc: string;
  perOrderCapUsdc: string;
  contingencyUsdc: string;
  spentUsdc: string;
  armedAt: Date | null;
  acceptancePolicyJson: unknown;
  confirmationSentence: string;
  policyConfigId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface FakePolicyConfigRow {
  id: string;
  name: string;
  totalBudgetUsdc: string;
  perOrderCapUsdc: string;
  contingencyUsdc: string;
  maxReplacementsPerCapability: number;
  allowedCapabilities: string[];
  denyIfCriticalFinding: boolean;
  minPassingVerdicts: number;
  deadlineSeconds: number;
  createdAt: Date;
}

export interface FakeOrderRow {
  id: string;
  mandateId: string;
  capability: string;
  direction: string;
  negotiationId: string | null;
  orderId: string | null;
  serviceId: string;
  providerAgentId: string | null;
  status: string;
  priceUsdc: string;
  isReplacementFor: string | null;
  createTxHash: string | null;
  payTxHash: string | null;
  deliverTxHash: string | null;
  rejectTxHash: string | null;
  clearTxHash: string | null;
  idempotencyKey: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface FakeDeliveryRow {
  id: string;
  orderId: string;
  deliveryId: string | null;
  deliverableType: string | null;
  deliverableSchema: unknown;
  deliverableText: string | null;
  contentHash: string | null;
  capStatus: string | null;
  schemaValidationResult: unknown;
  validationOutcome: string;
  submittedAt: Date | null;
  verifiedAt: Date | null;
  createdAt: Date;
}

export interface FakeReceiptEntryRow {
  id: string;
  mandateId: string;
  sequence: number;
  entryType: string;
  reasonCode: string | null;
  refOrderId: string | null;
  payloadJson: unknown;
  createdAt: Date;
}

export interface FakeAllowlistRow {
  id: string;
  capability: string;
  serviceId: string;
  agentName: string;
  priceUsdc: string;
  slaSeconds: number;
  active: boolean;
  verifiedLiveAt: Date | null;
  notes: string | null;
  createdAt: Date;
}

export interface FakeDb {
  mandates: FakeMandateRow[];
  policyConfigs: FakePolicyConfigRow[];
  orders: FakeOrderRow[];
  deliveries: FakeDeliveryRow[];
  receiptEntries: FakeReceiptEntryRow[];
  allowlist: FakeAllowlistRow[];
}

export function createFakeDb(): FakeDb {
  return { mandates: [], policyConfigs: [], orders: [], deliveries: [], receiptEntries: [], allowlist: [] };
}

function notFoundError(model: string): Error {
  return new Error(`fake-prisma: no ${model} row found matching query`);
}

function asRecord(x: object): Record<string, unknown> {
  return x as unknown as Record<string, unknown>;
}

/** Real Prisma treats an `undefined`-valued field in `create`/`data` as "not provided" (defaults apply), not "set to undefined" — plain object spread doesn't have that semantic, so callers merging create data over row defaults must strip undefined keys first. */
function stripUndefined(obj: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

function applyUpdateData<T extends object>(row: T, data: Record<string, unknown>): void {
  const target = asRecord(row);
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === 'object' && !(value instanceof Date) && 'increment' in (value as object)) {
      const current = parseFloat(String(target[key] ?? '0'));
      const inc = parseFloat(String((value as { increment: unknown }).increment));
      target[key] = (current + inc).toFixed(6);
    } else {
      target[key] = value;
    }
  }
}

function matchScalar(rowValue: unknown, cond: unknown): boolean {
  if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
    if ('not' in (cond as object)) return rowValue !== (cond as { not: unknown }).not;
    if ('notIn' in (cond as object)) return !(cond as { notIn: unknown[] }).notIn.includes(rowValue);
    if ('in' in (cond as object)) return (cond as { in: unknown[] }).in.includes(rowValue);
  }
  return rowValue === cond;
}

export function createFakePrisma(db: FakeDb) {
  function attachMandate(order: FakeOrderRow) {
    const mandate = db.mandates.find((m) => m.id === order.mandateId);
    return mandate ? { ...mandate, policyConfig: db.policyConfigs.find((p) => p.id === mandate.policyConfigId) } : null;
  }

  const mandate = {
    async findUniqueOrThrow(args: { where: { id: string }; include?: { policyConfig?: boolean } }) {
      const row = db.mandates.find((m) => m.id === args.where.id);
      if (!row) throw notFoundError('mandate');
      if (args.include?.policyConfig) {
        return { ...row, policyConfig: db.policyConfigs.find((p) => p.id === row.policyConfigId) ?? null };
      }
      return { ...row };
    },
    async findUnique(args: { where: { id: string } }) {
      const row = db.mandates.find((m) => m.id === args.where.id);
      return row ? { ...row } : null;
    },
    async update(args: { where: { id: string }; data: Record<string, unknown> }) {
      const row = db.mandates.find((m) => m.id === args.where.id);
      if (!row) throw notFoundError('mandate');
      applyUpdateData(row, args.data);
      return { ...row };
    },
    async create(args: { data: Partial<FakeMandateRow> & Record<string, unknown> }) {
      const row: FakeMandateRow = {
        id: nextId('mandate'),
        name: '',
        repoOwner: '',
        repoName: '',
        state: 'DRAFT',
        totalBudgetUsdc: '0',
        perOrderCapUsdc: '0',
        contingencyUsdc: '0',
        spentUsdc: '0',
        armedAt: null,
        acceptancePolicyJson: {},
        confirmationSentence: '',
        policyConfigId: '',
        createdAt: new Date(0),
        updatedAt: new Date(0),
        ...stripUndefined(args.data),
      };
      db.mandates.push(row);
      return { ...row };
    },
  };

  const order = {
    async findUnique(args: {
      where: { id?: string; orderId?: string; negotiationId?: string };
      include?: { mandate?: { include?: { policyConfig?: boolean } } };
    }) {
      let row: FakeOrderRow | undefined;
      if (args.where.id) row = db.orders.find((o) => o.id === args.where.id);
      else if (args.where.orderId) row = db.orders.find((o) => o.orderId === args.where.orderId);
      else if (args.where.negotiationId) row = db.orders.find((o) => o.negotiationId === args.where.negotiationId);
      if (!row) return null;
      if (args.include?.mandate) {
        return { ...row, mandate: attachMandate(row) };
      }
      return { ...row };
    },
    async findFirst(args: { where: Record<string, unknown> }) {
      const row = db.orders.find((o) => Object.entries(args.where).every(([k, v]) => matchScalar(asRecord(o)[k], v)));
      return row ? { ...row } : null;
    },
    async findMany(args?: { where?: Record<string, unknown>; select?: Record<string, boolean> }) {
      let rows = db.orders;
      if (args?.where) {
        rows = rows.filter((o) => Object.entries(args.where!).every(([k, v]) => matchScalar(asRecord(o)[k], v)));
      }
      if (args?.select) {
        const keys = Object.keys(args.select);
        return rows.map((o) => Object.fromEntries(keys.map((k) => [k, asRecord(o)[k]])));
      }
      return rows.map((o) => ({ ...o }));
    },
    async count(args: { where: Record<string, unknown> }) {
      return db.orders.filter((o) => Object.entries(args.where).every(([k, v]) => matchScalar(asRecord(o)[k], v))).length;
    },
    async update(args: { where: { id: string }; data: Record<string, unknown> }) {
      const row = db.orders.find((o) => o.id === args.where.id);
      if (!row) throw notFoundError('order');
      applyUpdateData(row, args.data);
      return { ...row };
    },
    async create(args: { data: Partial<FakeOrderRow> & Record<string, unknown> }) {
      const row: FakeOrderRow = {
        id: nextId('order'),
        mandateId: '',
        capability: '',
        direction: 'outbound',
        negotiationId: null,
        orderId: null,
        serviceId: '',
        providerAgentId: null,
        status: 'creating',
        priceUsdc: '0',
        isReplacementFor: null,
        createTxHash: null,
        payTxHash: null,
        deliverTxHash: null,
        rejectTxHash: null,
        clearTxHash: null,
        idempotencyKey: nextId('idem'),
        createdAt: new Date(0),
        updatedAt: new Date(0),
        ...stripUndefined(args.data),
      };
      db.orders.push(row);
      return { ...row };
    },
    async upsert(args: { where: { idempotencyKey: string }; create: Record<string, unknown>; update: Record<string, unknown> }) {
      const existing = db.orders.find((o) => o.idempotencyKey === args.where.idempotencyKey);
      if (existing) {
        applyUpdateData(existing, args.update);
        return { ...existing };
      }
      const row: FakeOrderRow = {
        id: nextId('order'),
        mandateId: '',
        capability: '',
        direction: 'outbound',
        negotiationId: null,
        orderId: null,
        serviceId: '',
        providerAgentId: null,
        status: 'creating',
        priceUsdc: '0',
        isReplacementFor: null,
        createTxHash: null,
        payTxHash: null,
        deliverTxHash: null,
        rejectTxHash: null,
        clearTxHash: null,
        idempotencyKey: args.where.idempotencyKey,
        createdAt: new Date(0),
        updatedAt: new Date(0),
        ...stripUndefined(args.create),
      };
      db.orders.push(row);
      return { ...row };
    },
  };

  const delivery = {
    async upsert(args: { where: { orderId: string }; create: Record<string, unknown>; update: Record<string, unknown> }) {
      const existing = db.deliveries.find((d) => d.orderId === args.where.orderId);
      if (existing) {
        applyUpdateData(existing, args.update);
        return { ...existing };
      }
      const row: FakeDeliveryRow = {
        id: nextId('delivery'),
        orderId: args.where.orderId,
        deliveryId: null,
        deliverableType: null,
        deliverableSchema: null,
        deliverableText: null,
        contentHash: null,
        capStatus: null,
        schemaValidationResult: null,
        validationOutcome: 'PENDING',
        submittedAt: null,
        verifiedAt: null,
        createdAt: new Date(0),
        ...stripUndefined(args.create),
      };
      db.deliveries.push(row);
      return { ...row };
    },
    async findMany(args: { where: { order: Record<string, unknown> }; include?: { order?: boolean } }) {
      const rows = db.deliveries.filter((d) => {
        const relatedOrder = db.orders.find((o) => o.id === d.orderId);
        if (!relatedOrder) return false;
        return Object.entries(args.where.order).every(([k, v]) => matchScalar(asRecord(relatedOrder)[k], v));
      });
      return rows.map((d) => {
        const relatedOrder = db.orders.find((o) => o.id === d.orderId)!;
        return args.include?.order ? { ...d, order: { ...relatedOrder } } : { ...d };
      });
    },
  };

  function makeReceiptEntry(store: FakeDb) {
    return {
      async findFirst(args: { where: { mandateId: string }; orderBy?: { sequence: 'asc' | 'desc' }; select?: Record<string, boolean> }) {
        const rows = store.receiptEntries.filter((r) => r.mandateId === args.where.mandateId);
        rows.sort((a, b) => (args.orderBy?.sequence === 'desc' ? b.sequence - a.sequence : a.sequence - b.sequence));
        const row = rows[0];
        if (!row) return null;
        if (args.select) {
          return Object.fromEntries(Object.keys(args.select).map((k) => [k, asRecord(row)[k]]));
        }
        return { ...row };
      },
      async findMany(args: { where: { mandateId: string }; orderBy?: { sequence: 'asc' | 'desc' } }) {
        const rows = store.receiptEntries.filter((r) => r.mandateId === args.where.mandateId);
        rows.sort((a, b) => (args.orderBy?.sequence === 'desc' ? b.sequence - a.sequence : a.sequence - b.sequence));
        return rows.map((r) => ({ ...r }));
      },
      async create(args: { data: Omit<FakeReceiptEntryRow, 'id' | 'createdAt'> }) {
        const row: FakeReceiptEntryRow = { id: nextId('receipt'), createdAt: new Date(0), ...args.data };
        store.receiptEntries.push(row);
        return { ...row };
      },
    };
  }

  const providerAllowlistEntry = {
    async findMany(args?: { where?: { capability?: string; active?: boolean }; orderBy?: { priceUsdc: 'asc' | 'desc' } }) {
      let rows = db.allowlist;
      if (args?.where) {
        rows = rows.filter((a) => Object.entries(args.where!).every(([k, v]) => matchScalar(asRecord(a)[k], v)));
      }
      rows = [...rows];
      if (args?.orderBy?.priceUsdc) {
        rows.sort((a, b) => {
          const diff = parseFloat(a.priceUsdc) - parseFloat(b.priceUsdc);
          return args.orderBy!.priceUsdc === 'desc' ? -diff : diff;
        });
      }
      return rows.map((a) => ({ ...a, priceUsdc: { toString: () => a.priceUsdc } as unknown as string }));
    },
  };

  const policyConfig = {
    async findUnique(args: { where: { id: string } }) {
      const row = db.policyConfigs.find((p) => p.id === args.where.id);
      return row ? { ...row } : null;
    },
    async create(args: { data: Partial<FakePolicyConfigRow> & Record<string, unknown> }) {
      const row: FakePolicyConfigRow = {
        id: nextId('policy'),
        name: '',
        totalBudgetUsdc: '0',
        perOrderCapUsdc: '0',
        contingencyUsdc: '0',
        maxReplacementsPerCapability: 1,
        allowedCapabilities: [],
        denyIfCriticalFinding: true,
        minPassingVerdicts: 2,
        deadlineSeconds: 86400,
        createdAt: new Date(0),
        ...stripUndefined(args.data),
      };
      db.policyConfigs.push(row);
      return { ...row };
    },
  };

  const client = {
    mandate,
    order,
    delivery,
    receiptEntry: makeReceiptEntry(db),
    providerAllowlistEntry,
    policyConfig,
  };

  return {
    ...client,
    async $transaction<T>(callback: (tx: typeof client) => Promise<T>): Promise<T> {
      return callback(client);
    },
  };
}
