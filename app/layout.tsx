import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Mandate — the autonomous release-procurement agent',
  description: 'Mandate watches a real GitHub release, hires independent CAP agents with real on-chain USDC, validates what comes back, and writes an append-only receipt graph — with no human in the loop after arming.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
