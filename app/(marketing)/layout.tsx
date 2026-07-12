export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mkt">
      <header className="mkt-nav">
        <div className="mkt-nav-inner">
          <a href="/" className="mkt-brand">🛡️ Mandate</a>
          <nav className="mkt-nav-links">
            <a href="#how-it-works">How it works</a>
            <a href="#features">Features</a>
            <a href="#security">Security</a>
            <a href="/mandates" className="btn">Launch app →</a>
          </nav>
        </div>
      </header>

      {children}

      <footer className="mkt-footer">
        <div className="mkt-footer-inner">
          <span>© 2026 Mandate — MIT licensed. Built for the CROO Agent Protocol hackathon.</span>
          <div className="mkt-footer-links">
            <a href="/mandates">Dashboard</a>
            <a href="#how-it-works">How it works</a>
            <a href="#security">Security</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
