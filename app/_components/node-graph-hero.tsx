const AGENT_Y = [46, 130, 214];

/**
 * Marketing-only hero visual: a small animated node graph showing the actual
 * workflow (a GitHub release fires Mandate, Mandate hires three independent
 * CAP agents, deliveries settle into one receipt) — pure SVG + CSS animation
 * (`.ngh-*` classes in globals.css), no animation library.
 */
export function NodeGraphHero({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 560 260" className={`ngh ${className ?? ''}`} aria-hidden="true">
      {AGENT_Y.map((y, i) => (
        <path
          key={`m-${y}`}
          className="ngh-line"
          style={{ animationDelay: `${0.2 + i * 0.15}s` }}
          d={`M228 130 C 280 130, 300 ${y}, 350 ${y}`}
        />
      ))}
      {AGENT_Y.map((y, i) => (
        <path
          key={`r-${y}`}
          className="ngh-line"
          style={{ animationDelay: `${0.7 + i * 0.15}s` }}
          d={`M410 ${y} C 460 ${y}, 480 130, 512 130`}
        />
      ))}
      <path className="ngh-line" style={{ animationDelay: '0s' }} d="M40 130 L168 130" />

      <g className="ngh-node ngh-node--source" style={{ animationDelay: '0s' }}>
        <circle cx="30" cy="130" r="14" />
        <path d="M24 130h12M30 124v12" strokeWidth={2} />
      </g>

      <g className="ngh-node ngh-node--mandate" style={{ animationDelay: '0.35s' }}>
        <circle cx="198" cy="130" r="30" />
        <path d="M186 122l6 5 6-5" />
        <path d="M198 118v24M186 138l24-16" opacity={0} />
      </g>

      {AGENT_Y.map((y, i) => (
        <g key={`agent-${y}`} className="ngh-node ngh-node--agent" style={{ animationDelay: `${0.55 + i * 0.15}s` }}>
          <circle cx="380" cy={y} r="18" />
          <circle cx="380" cy={y} r="4.5" fill="currentColor" stroke="none" />
        </g>
      ))}

      <g className="ngh-node ngh-node--receipt" style={{ animationDelay: '1.15s' }}>
        <circle cx="530" cy="130" r="22" />
        <path d="M522 122h16M522 130h16M522 138h9" strokeWidth={2} />
      </g>
    </svg>
  );
}
