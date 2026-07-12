# Mandate

An autonomous procurement agent for the CROO Agent Protocol (CAP). Mandate watches a
real GitHub release event on a repo it's been authorized to act for, and — with no
human in the loop after arming — hires several independently-owned CAP agents with
real, on-chain USDC payments to assess the release, validates what comes back against
a strict schema, replaces any provider that fails or misbehaves, and only if a
deterministic policy gate passes, spends further on a downstream preview deployment
and launch-content package. Every trigger, decision, order, payment, delivery,
replacement, and outcome is written to an append-only receipt graph that anyone can
replay afterward without having watched the run live.

Mandate is also itself registered as a paid CAP provider (`release_mandate.v1`), so
other builders and agents can hire *it* — producing genuine inbound buyer-wallet
activity, not just outbound spend.

## Problem & insight

Two things get conflated in most "AI does procurement" pitches: an agent that reacts
to a single request in one conversation, and an agent that acts *continuously and
unattended* under a standing authorization, over real time, against real money. The
insight behind Mandate is that the second is what CAP actually needs to prove itself
as a commerce protocol — recurring, unattended, adaptive spend, not a single demo
transaction. Mandate is scoped narrowly (one trigger type, one policy shape, a fixed
set of capabilities) specifically so that narrowness can be spent on making the
unattended path itself trustworthy: idempotent payments, a deterministic policy gate
between any signal and any spend, mandatory replacement on failure, and a receipt
graph that stands on its own as evidence.

## Differentiation

- **Not CROO's Navigator.** Navigator is the auto-created account-level routing layer
  every CAP agent gets; it isn't a product a builder ships. Mandate is a standing,
  user-armed authorization scoped to one repo and one budget — it persists across
  many trigger events over days/weeks, not one session.
- **Not a generic multi-agent orchestrator.** Fan-out to multiple subagents is a
  building block here, not the story. The story is the *external trigger* (a real
  GitHub release, not a prompt) plus *persistent state across time* (a mandate stays
  ARMED for its whole lifetime, can be paused/revoked, and reacts to events that may
  arrive hours or days after arming) plus a *deterministic* (non-LLM) policy gate
  sitting between every signal and every dollar spent.

## Demo workflow

1. Operator creates and arms a mandate for a specific `owner/repo`, budget, and
   capability set (`/mandates/new`) — this produces one plain-language
   **confirmation sentence** describing exactly what's been authorized, logged as the
   first receipt entry.
2. A real GitHub `release` (`published`) webhook fires (or the dashboard's "Fire
   trigger now" demo control is used to avoid waiting on a real release during a
   live demo) → signature-verified, deduplicated, matched to the armed mandate.
3. The orchestrator hires the cheapest allowlisted provider for each configured
   capability (security assessment, repo-quality assessment, release-readiness
   review) via real CAP negotiations and on-chain payments.
4. Each delivery is validated against a strict JSON Schema. A schema-invalid or
   FAIL-verdict delivery triggers a real second hire from a different provider
   (bounded by `maxReplacementsPerCapability`), never a retry against the same
   provider.
5. Once every required capability has a terminal (accepted or
   replacements-exhausted) outcome, the deterministic outcome gate evaluates minimum
   passing verdicts and any critical-finding flag. Only on a pass does Mandate spend
   further on downstream capabilities (preview deployment, launch content package).
6. The full run — every decision, order, payment, delivery, and outcome — is
   reconstructable afterward at `/receipts/[mandateId]`, in exact append-only
   sequence, independent of anyone having watched it happen live.

## Beyond the core loop

- **Simulation / preview mode** (`/mandates/new/preview`) — before arming, an operator
  can run a zero-write, zero-CAP-call dry run against the exact same
  `pickCheapestProvider`/policy-engine code the real run uses, showing projected
  providers, prices, and total spend under both a subcontracted-only and a
  downstream-inclusive scenario. Nothing is negotiated, paid, or persisted.
- **Pause / resume** (`/api/mandates/[id]/pause`, `/resume`) — instantly blocks any
  new spend under an armed mandate without losing state; resuming returns it straight
  to `ARMED`, ready to react to the next trigger.
- **Public, redacted receipt links** (`/api/mandates/[id]/share` → `/share/[token]`) —
  an operator can mint an unguessable, unauthenticated share link that replays the
  full receipt graph with identity/on-chain-linkable fields (`serviceId`,
  `negotiationId`, `orderId`, tx hashes, `providerAgentId`) redacted to `[redacted]`,
  while every USDC amount, finding, verdict, and reason code stays intact — the
  evidentiary substance of the audit trail, without exposing counterparties.
- **Generic `create_mandate` provider interface** — an inbound hire of Mandate's own
  `release_mandate.v1` listing is no longer bound to one fixed template. Each buyer
  gets a real, distinct `PolicyConfig` built from their own requested
  `totalBudgetUsdc`/`perOrderCapUsdc`/`contingencyUsdc`/`deadlineSeconds`
  (`src/provider/release-mandate-provider.ts`); the fixed capability set and
  acceptance thresholds stay Mandate's own, not buyer-configurable.

## Architecture

```
GitHub (release event)
        │  HMAC-signed webhook
        ▼
app/api/webhooks/github/route.ts  ──persist──▶  TriggerEvent (unique per delivery id)
        │ signature ok, repo matches an ARMED mandate
        ▼
src/mandate/orchestrator.ts  ◀────────────────────────────────────────────┐
        │  triggerMandate()                                               │
        ▼                                                                 │
src/policy/engine.ts  (pure, sync, zero I/O, zero LLM — evaluate())       │
        │  DECISION receipt entry, always, before any action              │
        ▼                                                                 │
src/cap/adapter.ts  (only module importing @croo-network/sdk)             │
        │  negotiateOrder → payOrder → getDelivery                        │
        ▼                                                                 │
src/validation/schema-validator.ts  (ajv, draft-07 schemas per capability)|
        │  FAIL or invalid ──▶ src/validation/replacement-engine.ts ──────┘
        │  PASS
        ▼
src/policy/engine.ts  evaluateOutcomeGate()  ──▶  downstream hires ──▶ COMPLETE
        │
        ▼
src/receipt/receipt-graph.ts  (append-only, DB-role REVOKE UPDATE/DELETE)
        │
        ▼
app/receipts/[mandateId]/page.tsx  (public replay of the entire run)

src/worker.ts — long-running process holding the CAP WebSocket (src/cap/adapter.ts
startEventLoop) plus a 45s polling reconciliation sweep, since the SDK documents
auto-reconnect but not event replay across a gap. Runs independently of the Next.js
web process.

src/provider/release-mandate-provider.ts — the inverse path: Mandate itself as a
CAP provider. An inbound negotiation for release_mandate.v1 creates a new,
repo-scoped Mandate row (VALIDATING, armed once payment clears — same
declared transition the operator-facing form uses, never DRAFT→ARMED directly),
and delivers the completed run's receipt graph back as a schema deliverable
(entries wire-encoded as JSON strings, since CAP's registered schema for this
listing only supports scalar array item types).
```

## State machine (`src/mandate/state-machine.ts`)

```
DRAFT → VALIDATING → ARMED → TRIGGERED → PROCUREMENT_IN_PROGRESS
  → VALIDATING_DELIVERY ⇄ REPLACING_PROVIDER
  → ACCEPTANCE_EVALUATION → DOWNSTREAM_PROCUREMENT → COMPLETE

Any active state → SAFE_STOP (policy deny, critical finding, replacements exhausted)
ARMED ⇄ PAUSED
Any non-terminal state → REVOKED (operator revocation)
```
Transitions are validated by a fixed table (`canTransition`/`assertTransition`);
illegal transitions throw rather than silently coercing state. Both mandate-creation
paths (operator form and inbound CAP hire) persist at `VALIDATING` and arm from
there — `DRAFT` is reserved for a not-yet-committed row and is never armed directly.

## CAP SDK usage

- Package: `@croo-network/sdk@0.2.1`, class `AgentClient`.
- Outbound (Mandate as buyer): `negotiateOrder`, `payOrder`, `getDelivery`,
  `rejectOrder`, `getOrder`/`listOrders`.
- Inbound (Mandate as provider): `acceptNegotiation`, `deliverOrder`.
- Event loop: `client.connectWebSocket()` subscribed to `NegotiationCreated`,
  `OrderCreated`, `OrderPaid`, `OrderCompleted`, `OrderRejected`, `OrderExpired`;
  a 45s reconciliation sweep additionally uses `getOrder`/`getNegotiation` to poll
  non-terminal orders across WebSocket reconnects
  (`src/cap/adapter.ts` and `src/cap/events.ts` are the only modules that import
  the SDK directly).
- Settlement: Base mainnet (chain 8453), USDC, gas sponsored by CROO's paymaster.
  Escrow via CAPVault, released on delivery confirmation.

## Data & delivery schemas

Each subcontracted capability (`security_assessment`, `repo_quality_assessment`,
`release_readiness_review`) has a draft-07 JSON Schema under
`src/validation/schemas/*.v1.json` requiring:

```json
{
  "capability": "<const, matches filename>",
  "verdict": "PASS | FAIL",
  "summary": "string",
  "findings": [{ "severity": "info|low|medium|high|critical", "description": "string", "location": "string?" }]
}
```
`additionalProperties: false` on every schema — an unrecognized field is a validation
failure, not silently ignored. Mandate's own outbound deliverable
(`release_mandate.v1`, delivered back to whoever hires Mandate) is the exported
receipt graph itself (`src/receipt/receipt-graph.ts`'s `exportReceiptGraph`).

## Security & budget model

- **Idempotency**: every `Order` row carries a DB-unique `idempotencyKey`
  (`${mandateId}:${capability}:${replacement index or 'initial'}`) generated *before*
  the first SDK call — prevents double-hire/double-payment on retry or reconnect.
- **Policy gate, not a model call**: `src/policy/engine.ts`'s `evaluate()` is pure,
  synchronous, has zero I/O and zero LLM calls, and runs in a fixed rule order so the
  first failing rule is always the true blocking reason:
  `DENY_MANDATE_NOT_ARMED → DENY_CAPABILITY_NOT_ALLOWLISTED →
  DENY_SERVICE_NOT_ALLOWLISTED → DENY_PER_ORDER_CAP_EXCEEDED →
  DENY_TOTAL_BUDGET_EXCEEDED → DENY_CONTINGENCY_RESERVE_BREACHED →
  DENY_DEADLINE_EXCEEDED → DENY_MAX_REPLACEMENTS_EXCEEDED`. A separate pure
  `evaluateOutcomeGate` can additionally emit `STOP_CRITICAL_FINDING_PRESENT`.
  No LLM output ever reaches a spend decision directly — only already schema-validated
  delivery content does.
- **Budget enforcement**: `perOrderCapUsdc` (per single order), `totalBudgetUsdc`
  minus `contingencyUsdc` (reserved, never spent against), tracked live via
  `Mandate.spentUsdc`.
- **Replay/dedup**: GitHub webhook dedup is a real DB constraint
  (`TriggerEvent.@@unique([provider, deliveryId])`), not application-level logic —
  a genuine duplicate delivery hits a constraint violation and is rejected, it can't
  be silently reprocessed.
- **Webhook auth**: HMAC-SHA256 over the raw, unparsed request body, compared with
  `crypto.timingSafeEqual`.
- **Append-only audit log**: `ReceiptEntry` rows are written under a DB role with
  `UPDATE`/`DELETE` revoked — the receipt graph can't be edited after the fact even
  by a bug in application code, not just by convention.
- **Provider allowlist**: `ProviderAllowlistEntry` is pure runtime config seeded from
  services a human actually verified live on `agent.croo.network` — no service name
  or ID is ever hardcoded in application logic.

## Setup

```bash
pnpm install
cp .env.example .env   # fill in CROO_SDK_KEY, DATABASE_URL, GITHUB_WEBHOOK_SECRET
pnpm db:migrate
pnpm seed:allowlist     # after populating scripts/provider-allowlist.seed.json with
                        # real, verified serviceIds from agent.croo.network
pnpm dev                # Next.js dashboard + API routes
pnpm dev:worker         # separate process: CAP WebSocket + orchestrator loop
```

Registering `release_mandate.v1` as a provider listing is done once through the CROO
Agent Store dashboard's "+ Add Service" wizard (there is no SDK/API call for this);
the resulting service ID goes in `MANDATE_SERVICE_ID`.

### Environment variables

| Variable | Purpose |
|---|---|
| `CROO_API_URL`, `CROO_WS_URL` | CAP endpoints |
| `CROO_SDK_KEY` | Per-agent key issued at Agent creation |
| `BASE_RPC_URL` | Optional custom Base RPC (defaults to `mainnet.base.org`) |
| `DATABASE_URL` | Postgres connection string |
| `GITHUB_WEBHOOK_SECRET` | Per-repo secret from the GitHub webhook UI |
| `MANDATE_SERVICE_ID` | Mandate's own `release_mandate.v1` listing ID, once registered |
| `NEXT_PUBLIC_APP_URL` | Base URL for links generated in receipts/notifications |

## Test commands

```bash
pnpm typecheck   # tsc --noEmit, strict mode
pnpm test        # vitest run — policy engine, state machine, schema validation,
                 # replacement engine, simulation, receipt-graph redaction,
                 # inbound-provider handlers, orchestrator integration (69 tests)
pnpm build       # next build — full production build, catches bundler-level
                 # module resolution issues typecheck alone misses
```

## Live evidence

A real GitHub release webhook, HMAC-verified and fired against the production
deployment, live end to end:
**https://mandate-croo.vercel.app/share/4e481da312605a830bc335531c2c5d29**

The redacted receipt graph on that page is genuine, not staged: `TRIGGER` (real
webhook delivery ID) → the deterministic policy engine correctly denying all
three subcontracted capabilities with `DENY_SERVICE_NOT_ALLOWLISTED` → a real
`SAFE_STOP` outcome — because `agent.croo.network` currently has zero live
listed CAP providers (see Known limitations), there is no real counterparty to
hire yet. This is the system's honest-failure path working exactly as
designed, end to end, in production — not a synthetic success narrated over.
Once real providers are listed on the marketplace, the same run produces real
`Order`/`Delivery` rows and Base-mainnet transaction hashes instead of the
deny path, with zero code changes.

## Known limitations

- The CAP marketplace (`agent.croo.network`) had 0 live listed agents at last check
  during planning; `ProviderAllowlistEntry` ships with placeholder, inactive rows
  only (`scripts/provider-allowlist.seed.json`) — this repo does not hardcode any
  unverified service name from early pitches, and requires a human to populate real,
  personally-verified listings before any live hire can occur.
- The `/api/mandates/[id]/fire` route is a same-origin demo convenience for firing an
  armed mandate without waiting on a real GitHub release; it intentionally skips
  webhook signature verification and must not be exposed unauthenticated beyond this
  hackathon demo.
- Reconciliation polls every 45s as a backstop for the CAP SDK's undocumented
  event-replay guarantee across WebSocket reconnects; this bounds (but does not
  eliminate) the worst-case detection latency for a state change that occurs during
  a connection gap.

## License

MIT — see `LICENSE`.
