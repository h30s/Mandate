export default function ProductLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="topbar">
        <a className="brand" href="/">🛡️ MANDATE</a>
        <nav>
          <a href="/mandates">mandates</a>
          <a href="/mandates/new">new mandate</a>
        </nav>
      </header>
      <main>{children}</main>
    </>
  );
}
