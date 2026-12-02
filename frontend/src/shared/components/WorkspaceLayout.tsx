import { useState } from "react";
import type { ReactNode } from "react";
import { NavLink, Navigate } from "react-router-dom";
import { authErrorMessage } from "../../features/auth/api/auth-error";
import { useAuth } from "../../features/auth/state/auth-context";
import { Brand } from "./Brand";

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

  return (
    <div className="workspace-layout">
      <header className="workspace-header">
        <Brand />
        <span className="workspace-label">HR WORKSPACE</span>
        <nav className="workspace-nav" aria-label="Primary">
          <NavLink to="/workspace" className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
            Workspace
          </NavLink>
          <NavLink to="/employees" className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
            Employees
          </NavLink>
          <NavLink to="/salary-components" className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
            Components
          </NavLink>
          <NavLink to="/salary-templates" className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
            Templates
          </NavLink>
          <NavLink to="/fx-rates" className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
            FX Rates
          </NavLink>
          <NavLink to="/payroll" className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
            Payroll
          </NavLink>
          <NavLink to="/analytics" className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
            Analytics
          </NavLink>
        </nav>
        <button
          className="secondary-button"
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
      </header>
      <main className="workspace-main">
        {error && <div role="alert" className="form-alert">{error}</div>}
        {children}
      </main>
      <footer className="workspace-footer">ACME Salary Management · People first.</footer>
    </div>
  );
}
