import { BrandMark } from '../_components/brand-mark';

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mkt">
      <header className="mkt-nav">
        <div className="mkt-nav-inner">
          <a href="/" className="mkt-brand">
            <BrandMark size={22} />
            Mandate
          </a>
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
        <div className="mkt-footer-top">
          <div>
            <div className="mkt-footer-brand">
              <BrandMark size={20} />
              Mandate
            </div>
            <p>Set the rules. Get the outcome. An agent that keeps a standing promise, not just a prompt.</p>
          </div>
          <div className="mkt-footer-col">
            <h4>Product</h4>
            <ul>
              <li><a href="/mandates">Dashboard</a></li>
              <li><a href="/mandates/new">Arm a mandate</a></li>
            </ul>
          </div>
          <div className="mkt-footer-col">
            <h4>Learn</h4>
            <ul>
              <li><a href="#how-it-works">How it works</a></li>
              <li><a href="#features">Features</a></li>
            </ul>
          </div>
          <div className="mkt-footer-col">
            <h4>Trust</h4>
            <ul>
              <li><a href="#security">Security</a></li>
            </ul>
          </div>
        </div>
        <div className="mkt-footer-bottom">
          <span>© 2026 Mandate — MIT licensed.</span>
          <span>Built for the CROO Agent Protocol hackathon.</span>
        </div>
      </footer>
    </div>
  );
}
