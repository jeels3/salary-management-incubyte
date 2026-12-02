import { Link, Navigate } from "react-router-dom";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import { useAuth } from "../state/auth-context";

export function WorkspacePage() {
  const { session, isLoading } = useAuth();
  if (isLoading) {
    return null;
  }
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

        <section className="account-card" aria-labelledby="templates-card-heading">
          <div className="account-card-heading">
            <div className="account-avatar" aria-hidden="true">ST</div>
            <div><h2 id="templates-card-heading">Salary templates</h2><span>Reusable packages &amp; previews</span></div>
          </div>
          <p className="card-copy">Bundle active components per currency, configure defaults, and preview monthly gross, net, and CTC.</p>
          <Link to="/salary-templates" className="primary-button inline-button link-button">
            Open salary templates
          </Link>
        </section>

        <section className="account-card" aria-labelledby="fx-card-heading">
          <div className="account-card-heading">
            <div className="account-avatar" aria-hidden="true">FX</div>
            <div><h2 id="fx-card-heading">Currencies &amp; FX</h2><span>Rates &amp; USD conversion</span></div>
          </div>
          <p className="card-copy">Maintain supported currencies, record effective-dated USD exchange rates, and test USD reporting conversions.</p>
          <Link to="/fx-rates" className="primary-button inline-button link-button">
            Open FX rates
          </Link>
        </section>

        <section className="account-card" aria-labelledby="payroll-card-heading">
          <div className="account-card-heading">
            <div className="account-avatar" aria-hidden="true">PR</div>
            <div><h2 id="payroll-card-heading">Monthly payroll</h2><span>Proration &amp; finalization</span></div>
          </div>
          <p className="card-copy">Generate monthly salary drafts with calendar-day proration, review breakdowns, and finalize records.</p>
          <Link to="/payroll" className="primary-button inline-button link-button">
            Open payroll
          </Link>
        </section>

        <section className="account-card" aria-labelledby="analytics-card-heading">
          <div className="account-card-heading">
            <div className="account-avatar" aria-hidden="true">AN</div>
            <div><h2 id="analytics-card-heading">Salary analytics</h2><span>USD-normalized insights</span></div>
          </div>
          <p className="card-copy">Explore finalized compensation totals, medians, trends, and breakdowns by country, department, and component.</p>
          <Link to="/analytics" className="primary-button inline-button link-button">
            Open analytics
          </Link>
        </section>
      </div>
    </WorkspaceLayout>
  );
}
