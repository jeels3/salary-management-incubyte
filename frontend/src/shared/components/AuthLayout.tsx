import type { ReactNode } from "react";
import { Brand } from "./Brand";

export function AuthLayout({ children }: { children: ReactNode }) {
  return <div className="auth-layout">
    <aside className="brand-panel" aria-label="About ACME">
      <Brand />
      <div className="brand-story">
        <span className="eyebrow">YOUR PEOPLE. YOUR POTENTIAL.</span>
        <h2>A clearer view of<br /><span>compensation.</span></h2>
        <p>One place for the people behind every number.<br className="desktop-break" /> Welcome to your HR workspace.</p>
        <div className="brand-art" aria-hidden="true">
          <div className="art-orbit" /><div className="art-orbit art-orbit-inner" />
          <div className="art-grid"><i /><i /><i /><i /><i /></div>
          <span className="art-disc" />
        </div>
      </div>
      <div className="brand-footer"><span>ACME PEOPLE OPERATIONS</span><span>Built around people.</span></div>
    </aside>
    <div className="auth-content">
      <header className="auth-topbar"><Brand /><span>HR WORKSPACE</span></header>
      <main className="auth-main">{children}</main>
      <footer className="auth-footer">ACME Salary Management<span>Thoughtfully connected.</span></footer>
    </div>
  </div>;
}
