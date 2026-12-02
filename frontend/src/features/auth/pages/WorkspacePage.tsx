import { Link, Navigate } from "react-router-dom";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import { useAuth } from "../state/auth-context";

export function WorkspacePage() {
  const { session } = useAuth();
  if (!session) {
    return <Navigate to="/login" replace />;
  }

  return (
    <WorkspaceLayout>
      <span className="section-tag"><span className="tag-line" />WELCOME TO ACME</span>
      <h1>You’re in good company.</h1>
      <p className="workspace-description">Your HR account is connected. This is your place to begin.</p>
      <div className="workspace-grid">
        <section className="account-card" aria-labelledby="account-heading">
          <div className="account-card-heading">
            <div className="account-avatar" aria-hidden="true">HR</div>
            <div><h2 id="account-heading">Your account</h2><span>Signed in securely</span></div>
          </div>
          <dl>
            <div><dt>Email address</dt><dd>{session.account.email}</dd></div>
            <div>
              <dt>Session expires</dt>
              <dd>{new Date(session.expiresAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</dd>
            </div>
          </dl>
        </section>

        <section className="account-card" aria-labelledby="directory-card-heading">
          <div className="account-card-heading">
            <div className="account-avatar" aria-hidden="true">EM</div>
            <div><h2 id="directory-card-heading">People directory</h2><span>Manage employee records</span></div>
          </div>
          <p className="card-copy">Create, search, filter, update, deactivate, and reactivate employees while preserving employment periods.</p>
          <Link to="/employees" className="primary-button inline-button link-button">
            Open employee directory
          </Link>
        </section>

        <section className="account-card" aria-labelledby="components-card-heading">
          <div className="account-card-heading">
            <div className="account-avatar" aria-hidden="true">SC</div>
            <div><h2 id="components-card-heading">Salary components</h2><span>Earnings, deductions &amp; benefits</span></div>
          </div>
          <p className="card-copy">Configure fixed and percentage components, calculation bases, currencies, and proration rules.</p>
          <Link to="/salary-components" className="primary-button inline-button link-button">
            Open salary components
          </Link>
        </section>
      </div>
    </WorkspaceLayout>
  );
}
