import { useState } from "react";
import type { ReactNode } from "react";
import { NavLink, Navigate } from "react-router-dom";
import { authErrorMessage } from "../../features/auth/api/auth-error";
import { useAuth } from "../../features/auth/state/auth-context";
import { Brand } from "./Brand";

function SidebarIcon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d={path} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function WorkspaceLayout({ children }: { children: ReactNode }) {
  const { session, isLoading, signOut } = useAuth();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  if (isLoading) {
    return null;
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  const formattedExpiry = new Date(session.expiresAt).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <div className="workspace-layout">
      <aside className="workspace-sidebar" aria-label="Workspace sidebar">
        <div className="sidebar-top">
          <div className="sidebar-brand-row">
            <Brand />
            <span className="sidebar-badge">HR WORKSPACE</span>
          </div>

          <nav className="sidebar-nav" aria-label="Primary">
            <div className="sidebar-group-label">Dashboard</div>
            <NavLink to="/analytics" className={({ isActive }) => isActive ? "sidebar-link active" : "sidebar-link"}>
              <SidebarIcon path="M3 16h14M5 13V9m5 4V5m5 8V7" />
              <span>Analytics</span>
            </NavLink>

            <div className="sidebar-group-label">Compensation &amp; People</div>
            <NavLink to="/employees" className={({ isActive }) => isActive ? "sidebar-link active" : "sidebar-link"}>
              <SidebarIcon path="M14 16v-1a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v1M8.5 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.5 7v-1a3 3 0 0 0-2.2-2.9M13.5 3.3a3 3 0 0 1 0 5.4" />
              <span>Employees</span>
            </NavLink>
            <NavLink to="/salary-components" className={({ isActive }) => isActive ? "sidebar-link active" : "sidebar-link"}>
              <SidebarIcon path="M4 6h12M4 10h12M4 14h8" />
              <span>Components</span>
            </NavLink>
            <NavLink to="/salary-templates" className={({ isActive }) => isActive ? "sidebar-link active" : "sidebar-link"}>
              <SidebarIcon path="M4 4h5v5H4V4Zm7 0h5v5h-5V4ZM4 11h5v5H4v-5Zm7 2.5h5" />
              <span>Templates</span>
            </NavLink>
            <NavLink to="/fx-rates" className={({ isActive }) => isActive ? "sidebar-link active" : "sidebar-link"}>
              <SidebarIcon path="M10 3v14m3.5-11.5h-5a2.5 2.5 0 0 0 0 5h3a2.5 2.5 0 0 1 0 5h-5" />
              <span>FX Rates</span>
            </NavLink>
            <NavLink to="/payroll" className={({ isActive }) => isActive ? "sidebar-link active" : "sidebar-link"}>
              <SidebarIcon path="M4 5h12a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm0 4h14M7 13h3" />
              <span>Payroll</span>
            </NavLink>
          </nav>
        </div>

        <div className="sidebar-session" aria-label="Account session">
          <div className="sidebar-session-row">
            <span className="sidebar-session-label">Email address</span>
            <span className="sidebar-session-value">{session.account.email}</span>
          </div>
          <div className="sidebar-session-row">
            <span className="sidebar-session-label">Session expires</span>
            <span className="sidebar-session-value">{formattedExpiry}</span>
          </div>
          <button
            className="sidebar-signout-button"
            disabled={pending}
            onClick={async () => {
              setError("");
              setPending(true);
              try {
                await signOut();
              } catch (failure) {
                setError(authErrorMessage(failure));
              } finally {
                setPending(false);
              }
            }}
          >
            {pending ? "Signing out…" : "Sign out"}
          </button>
        </div>
      </aside>

      <div className="workspace-shell-body">
        <main className="workspace-main">
          {error && <div role="alert" className="form-alert">{error}</div>}
          {children}
        </main>
        <footer className="workspace-footer">ACME Salary Management · People first.</footer>
      </div>
    </div>
  );
}
