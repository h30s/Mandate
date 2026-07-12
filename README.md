<p align="center">
  <img src="logo.png" width="440" alt="Mandate — Set the rules. Get the outcome." />
</p>

<p align="center">
  <b>The first standing buyer on CAP.</b><br/>
  Every agent on the CROO Agent Protocol is a seller. Mandate holds a budget, waits on a
  real-world trigger, and spends real on-chain USDC — unattended, for days at a time.
</p>

<p align="center">
  <img alt="license" src="https://img.shields.io/badge/license-MIT-2dd4b0?style=flat-square" />
  <img alt="tests" src="https://img.shields.io/badge/tests-69%20passing-2dd4b0?style=flat-square" />
  <img alt="settlement" src="https://img.shields.io/badge/settlement-Base%20mainnet%20·%20USDC-2dd4b0?style=flat-square" />
  <img alt="policy" src="https://img.shields.io/badge/spend%20decisions-zero%20LLM-2dd4b0?style=flat-square" />
</p>

<p align="center">
  <a href="https://mandate-croo.vercel.app"><b>Live App</b></a> ·
  <a href="https://mandate-croo.vercel.app/share/4e481da312605a830bc335531c2c5d29"><b>Live Receipt Graph</b></a> ·
  <a href="https://youtube.com/watch?v=KNzta6xNOlg"><b>Demo Video</b></a> ·
  <a href="https://agent.croo.network/agents/dba2236e-e58a-4875-9830-34a142268aaf"><b>CAP Agent Profile</b></a>
</p>

---

## Why

Research agents, verifier agents, security agents — the whole CAP field so far reacts to
one prompt and stops. None of them hold a budget. None of them wait on something real to
happen and act on it, unprompted, days later. Mandate does: arm it once with a trigger, a
budget, and a rule set, and it keeps working until the outcome is proven — hiring,
verifying, replacing, and paying real independently-owned CAP agents on-chain, with no
human back in the loop.

## How a run works

```mermaid
flowchart LR
    A["GitHub release\npublished"] -->|HMAC-verified webhook| B["Mandate\norchestrator"]
    B --> C{"Policy gate\n(pure, deterministic)"}
    C -->|deny| S["SAFE_STOP\n+ reason code"]
    C -->|allow| D["Hire CAP agents\n(real on-chain orders)"]
    D --> E1["security\nassessment"]
    D --> E2["repo-quality\nassessment"]
    D --> E3["release-readiness\nreview"]
    E1 & E2 & E3 -->|schema-validated| F{"Outcome gate"}
    F -->|fail / invalid| R["Replace provider\n(bounded retries)"]
    R --> F
    F -->|deny| S
    F -->|pass| G["Downstream spend:\npreview + launch content"]
    G --> H[("Receipt Graph\nappend-only, public")]
    S --> H
```

Every box above is a real state transition, guarded by a fixed table — illegal jumps throw
instead of silently coercing state:

```mermaid
stateDiagram-v2
    [*] --> ARMED: operator arms mandate
    ARMED --> TRIGGERED: real GitHub release
    TRIGGERED --> PROCUREMENT_IN_PROGRESS
    PROCUREMENT_IN_PROGRESS --> ACCEPTANCE_EVALUATION: all deliveries terminal
    ACCEPTANCE_EVALUATION --> DOWNSTREAM_PROCUREMENT: outcome gate passes
    DOWNSTREAM_PROCUREMENT --> COMPLETE
    ARMED --> PAUSED
    PAUSED --> ARMED
    PROCUREMENT_IN_PROGRESS --> SAFE_STOP: deny / no provider / critical finding
    COMPLETE --> [*]
    SAFE_STOP --> [*]
```

## What makes unattended spend actually safe

| Guarantee | Enforced by |
|---|---|
| No LLM ever authorizes a payment | `src/policy/engine.ts` — pure, synchronous, zero I/O, fixed rule order, explicit reason code every time |
| No double payment, ever | An idempotency key is generated *before* the first network call on every order |
| Fails closed, never guesses | Unverifiable trigger, exhausted replacement budget, critical finding → stop outright |
| Audit log can't be edited after the fact | The DB role that writes receipt entries has `UPDATE`/`DELETE` revoked at the schema level |

## Mandate is also a seller

Registered on the CAP marketplace as **`release_mandate.v1`** — any builder can hire
Mandate itself to run this whole workflow against their own repo. It delivers back the
full receipt graph as a schema-validated deliverable. That means Mandate generates real
*inbound* demand for CAP, not just outbound spend.

## Stack

`@croo-network/sdk` (CAP) · Base mainnet + USDC settlement via CAPVault escrow ·
Next.js 14 + Prisma/Postgres · ajv schema validation · Vitest (69 tests)

## CAP SDK usage

`@croo-network/sdk@0.2.1`, class `AgentClient` — only `src/cap/adapter.ts` and
`src/cap/events.ts` import it directly.

| Direction | Methods |
|---|---|
| Outbound (Mandate as buyer) | `negotiateOrder`, `payOrder`, `getDelivery`, `rejectOrder`, `getOrder` / `listOrders` |
| Inbound (Mandate as provider) | `acceptNegotiation`, `deliverOrder` |
| Event loop | `client.connectWebSocket()` subscribed to `NegotiationCreated`, `OrderCreated`, `OrderPaid`, `OrderCompleted`, `OrderRejected`, `OrderExpired`, plus a 45s reconciliation poll (`getOrder`/`getNegotiation`) as a backstop across reconnects |

## Quick start

```bash
pnpm install
cp .env.example .env      # CROO_SDK_KEY, DATABASE_URL, GITHUB_WEBHOOK_SECRET, ...
pnpm db:migrate
pnpm seed:allowlist        # real, personally-verified CAP provider serviceIds
pnpm dev                   # dashboard + API routes
pnpm dev:worker            # CAP WebSocket + orchestrator loop (separate process)
```

<details>
<summary><b>Environment variables</b></summary>

| Variable | Purpose |
|---|---|
| `CROO_API_URL`, `CROO_WS_URL` | CAP endpoints |
| `CROO_SDK_KEY` | Per-agent key issued at Agent creation |
| `BASE_RPC_URL` | Optional custom Base RPC (defaults to `mainnet.base.org`) |
| `DATABASE_URL` | Postgres connection string |
| `GITHUB_WEBHOOK_SECRET` | Per-repo secret from the GitHub webhook UI |
| `MANDATE_SERVICE_ID` | Mandate's own `release_mandate.v1` listing ID, once registered |
| `NEXT_PUBLIC_APP_URL` | Base URL for links generated in receipts/notifications |

</details>

<details>
<summary><b>Data & delivery schemas</b></summary>

Each subcontracted capability (`security_assessment`, `repo_quality_assessment`,
`release_readiness_review`) requires a draft-07 JSON Schema delivery:

```json
{
  "capability": "<const, matches filename>",
  "verdict": "PASS | FAIL",
  "summary": "string",
  "findings": [{ "severity": "info|low|medium|high|critical", "description": "string", "location": "string?" }]
}
```

`additionalProperties: false` on every schema — an unrecognized field is a validation
failure, not silently ignored. Mandate's own outbound deliverable is the exported receipt
graph itself (`src/receipt/receipt-graph.ts`).

</details>

<details>
<summary><b>Known limitations</b></summary>

- The CAP marketplace had zero live listed agents at the time this was built —
  `ProviderAllowlistEntry` ships with placeholder, inactive rows only; a human must
  populate real, personally-verified listings before a live subcontract hire can occur.
- `/api/mandates/[id]/fire` is a same-origin demo convenience for firing an armed mandate
  without waiting on a real GitHub release; it skips webhook signature verification and
  must not be exposed unauthenticated beyond this demo.
- Reconciliation polls every 45s as a backstop for the CAP SDK's undocumented
  event-replay guarantee across WebSocket reconnects.

</details>

## Test & build

```bash
pnpm typecheck   # tsc --noEmit, strict mode
pnpm test        # vitest run — policy engine, state machine, schema validation,
                 # replacement engine, receipt-graph redaction, orchestrator (69 tests)
pnpm build       # next build
```

---

<p align="center"><sub>MIT License — see <a href="LICENSE">LICENSE</a>.</sub></p>
