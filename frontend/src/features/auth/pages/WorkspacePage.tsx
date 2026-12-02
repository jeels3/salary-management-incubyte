import { Navigate } from "react-router-dom";
import { useAuth } from "../state/auth-context";
import { Brand } from "../../../shared/components/Brand";
import { useState } from "react";
import { authErrorMessage } from "../api/auth-error";

export function WorkspacePage() {
  const { session, signOut } = useAuth();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  if (!session) { return <Navigate to="/login" replace />; }

  return <div className="workspace-layout">
    <header className="workspace-header"><Brand /><span className="workspace-label">HR WORKSPACE</span>
      <button className="secondary-button" disabled={pending} onClick={async () => {
        setError("");
        setPending(true);
        try { await signOut(); } catch (failure) { setError(authErrorMessage(failure)); }
        finally { setPending(false); }
      }}>{pending ? "Signing out…" : "Sign out"}</button>
    </header>
    <main className="workspace-main">
      <span className="section-tag"><span className="tag-line" />WELCOME TO ACME</span>
      <h1>You’re in good company.</h1>
      <p className="workspace-description">Your HR account is connected. This is your place to begin.</p>
      {error && <div role="alert" className="form-alert">{error}</div>}
      <section className="account-card" aria-labelledby="account-heading">
        <div className="account-card-heading"><div className="account-avatar" aria-hidden="true">HR</div>
          <div><h2 id="account-heading">Your account</h2><span>Signed in securely</span></div>
        </div>
        <dl><div><dt>Email address</dt><dd>{session.account.email}</dd></div>
          <div><dt>Session expires</dt><dd>{new Date(session.expiresAt).toLocaleString(undefined, {
            dateStyle: "medium", timeStyle: "short",
          })}</dd></div></dl>
      </section>
    </main>
    <footer className="workspace-footer">ACME Salary Management · People first.</footer>
  </div>;
}
