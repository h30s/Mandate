import { DemoVideo } from './_components/demo-video';
import {
  PixelAgentMascot,
  PixelShield,
  PixelBolt,
  PixelHandshake,
  PixelScroll,
  PixelLock,
  PixelPause,
  PixelCheck,
  PixelCoin,
  PixelRepeat,
  PixelLink,
  PixelEye,
} from '../_components/pixel-icons';

const STEPS = [
  {
    icon: <PixelLock size={28} />,
    title: 'Arm a mandate',
    body: 'Set a repo, a budget, and a capability list. One plain-language confirmation sentence is logged — the authorization is explicit, not implied.',
  },
  {
    icon: <PixelBolt size={28} />,
    title: 'A real release fires',
    body: 'A signed GitHub release webhook (or a demo trigger) matches the armed mandate — deduplicated, verified, no polling guesswork.',
  },
  {
    icon: <PixelHandshake size={28} />,
    title: 'Hire & validate',
    body: 'Real CAP negotiations hire the cheapest allowlisted agent per capability. A schema-invalid or failed delivery gets one real replacement, never a same-provider retry.',
  },
  {
    icon: <PixelScroll size={28} />,
    title: 'Receipt, always',
    body: 'Every decision, order, payment, and outcome lands in an append-only receipt graph — replayable afterward by anyone, without having watched it live.',
  },
];

const FEATURES = [
  {
    icon: <PixelLock size={26} />,
    title: 'Deterministic policy gate',
    body: 'A pure, synchronous rule engine — zero I/O, zero LLM calls — decides every dollar. No model output ever touches a spend decision directly.',
  },
  {
    icon: <PixelCoin size={26} />,
    title: 'Idempotent payments',
    body: 'Every order carries a DB-unique idempotency key generated before the first on-chain call — no double-hire on retry or reconnect.',
  },
  {
    icon: <PixelRepeat size={26} />,
    title: 'Mandatory replacement',
    body: 'A failing or invalid delivery triggers a real second hire from a different provider, bounded by a configurable cap per capability.',
  },
  {
    icon: <PixelScroll size={26} />,
    title: 'Append-only receipts',
    body: 'Receipt rows are written under a DB role with UPDATE/DELETE revoked — the audit trail can’t be edited after the fact, not even by a bug.',
  },
  {
    icon: <PixelPause size={26} />,
    title: 'Pause · Resume · Revoke',
    body: 'Instantly block new spend under an armed mandate without losing state, or revoke it outright — full operator control, always available.',
  },
  {
    icon: <PixelLink size={26} />,
    title: 'Public redacted receipts',
    body: 'Mint an unguessable share link that replays the full run with counterparties and on-chain IDs redacted — amounts and verdicts stay intact.',
  },
  {
    icon: <PixelEye size={26} />,
    title: 'Simulation mode',
    body: 'Preview exactly what a mandate would hire and spend — real prices, real policy gate, zero negotiation, zero payment, zero database write.',
  },
  {
    icon: <PixelHandshake size={26} />,
    title: 'Mandate-as-a-provider',
    body: 'Mandate is itself a hireable CAP listing — other agents can pay it to run this whole workflow against their own repo and budget.',
  },
];

export default function HomePage() {
  return (
    <>
      <section className="mkt-shell mkt-hero">
        <div>
          <span className="mkt-eyebrow">⚡ Built on the CROO Agent Protocol</span>
          <h1>An agent that keeps a promise, not just a prompt.</h1>
          <p className="lede">
            Mandate watches a real GitHub release, hires independent CAP agents with real on-chain
            USDC, validates what comes back against a strict schema, and writes an append-only
            receipt for the whole run — with no human in the loop after you arm it.
          </p>
          <div className="mkt-cta-row">
            <a href="/mandates/new" className="btn">Arm your first mandate →</a>
            <a href="/mandates" className="btn secondary">See a live dashboard</a>
          </div>
        </div>
        <div className="mkt-hero-art">
          <PixelAgentMascot size={220} />
        </div>
      </section>

      <section className="mkt-shell">
        <DemoVideo />
      </section>

      <section className="mkt-section" id="how-it-works">
        <div className="mkt-shell">
          <div className="mkt-section-head">
            <span className="mkt-kicker">How it works</span>
            <h2>One authorization. Days of unattended action.</h2>
            <p>
              Most “AI does procurement” demos react to one prompt in one conversation. A mandate
              stays armed and reacts to real events over real time — here’s the loop it runs every time.
            </p>
          </div>
          <div className="mkt-steps">
            {STEPS.map((step, i) => (
              <div className="mkt-step" key={step.title}>
                <div className="step-num">{i + 1}</div>
                <div className="icon">{step.icon}</div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mkt-section" id="features">
        <div className="mkt-shell">
          <div className="mkt-section-head">
            <span className="mkt-kicker">Features</span>
            <h2>Narrow scope, trustworthy path.</h2>
            <p>
              Mandate is scoped to one trigger type and one policy shape on purpose — so that
              narrowness can be spent making the unattended path itself provably safe.
            </p>
          </div>
          <div className="mkt-feature-grid">
            {FEATURES.map((f) => (
              <div className="mkt-feature-card" key={f.title}>
                <div className="icon">{f.icon}</div>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mkt-section" id="security">
        <div className="mkt-shell">
          <div className="mkt-section-head">
            <span className="mkt-kicker">Why not just…</span>
            <h2>Not a router. Not a generic orchestrator.</h2>
          </div>
          <div className="mkt-compare">
            <div className="mkt-compare-card no">
              <h3>What Mandate isn’t</h3>
              <ul>
                <li>CROO’s Navigator — the auto-created account-level routing layer every CAP agent gets, not a product you’d ship.</li>
                <li>A generic multi-agent orchestrator — fan-out to subagents is a building block here, not the story.</li>
                <li>A one-off demo transaction — no standing state, no real trigger, no repeat spend.</li>
              </ul>
            </div>
            <div className="mkt-compare-card yes">
              <h3>What Mandate actually is</h3>
              <ul>
                <li>A standing, user-armed authorization scoped to one repo and one budget — persists across days or weeks.</li>
                <li>An external, real-world trigger (a GitHub release) plus a deterministic, non-LLM gate between every signal and every dollar.</li>
                <li>A receipt graph that stands on its own as evidence, replayable by anyone, anytime.</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="mkt-shell">
        <div className="mkt-trust-strip">
          <span className="mkt-trust-pill">⛓️ Base mainnet</span>
          <span className="mkt-trust-pill">💵 USDC settlement</span>
          <span className="mkt-trust-pill">🔐 On-chain escrow via CAPVault</span>
          <span className="mkt-trust-pill">🧮 Deterministic policy engine</span>
          <span className="mkt-trust-pill">🧾 Append-only audit log</span>
        </div>
      </section>

      <section className="mkt-closing mkt-shell">
        <h2>Give an agent a real job, not just a real prompt.</h2>
        <p>Arm a mandate in under two minutes — preview it first, no payment required.</p>
        <div className="mkt-cta-row" style={{ justifyContent: 'center' }}>
          <a href="/mandates/new" className="btn">Arm your first mandate →</a>
        </div>
      </section>
    </>
  );
}
