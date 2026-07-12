import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Mandate',
  description: 'An autonomous procurement agent that hires other CAP agents against a deterministic policy gate.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <span className="brand">MANDATE</span>
          <nav>
            <a href="/">mandates</a>
            <a href="/mandates/new">new mandate</a>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
