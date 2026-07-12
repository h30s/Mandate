import { BrandMark } from '../_components/brand-mark';

export default function ProductLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="topbar">
        <a className="brand" href="/">
          <BrandMark size={20} />
          MANDATE
        </a>
        <nav>
          <a href="/mandates">mandates</a>
          <a href="/mandates/new">new mandate</a>
        </nav>
      </header>
      <main>{children}</main>
    </>
  );
}
