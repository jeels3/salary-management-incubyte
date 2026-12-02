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
      <div className="page-header-row">
        <div>
          <span className="section-tag"><span className="tag-line" />WELCOME TO ACME</span>
          <h1>You’re in good company.</h1>
          <p className="workspace-description">
            Manage your people, compensation packages, exchange rates, monthly payroll runs, and USD-normalized analytics from one workspace.
          </p>
        </div>
      </div>

      <section className="session-banner" aria-labelledby="account-heading">
        <div className="account-card-heading" style={{ borderBottom: 0, paddingBottom: 0 }}>
          <div className="account-avatar" aria-hidden="true">HR</div>
          <div>
            <h2 id="account-heading">Your account</h2>
            <span>Signed in securely</span>
          </div>
        </div>
        <div className="session-banner-meta">
          <div className="session-banner-item">
            <span className="session-banner-label">Email address</span>
            <span className="session-banner-value">{session.account.email}</span>
          </div>
          <div className="session-banner-item">
            <span className="session-banner-label">Session expires</span>
            <span className="session-banner-value">
              {new Date(session.expiresAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
            </span>
          </div>
        </div>
      </section>

      <div className="workspace-grid">
        <section className="account-card" aria-labelledby="directory-card-heading">
          <div className="account-card-heading">
            <div className="account-avatar" aria-hidden="true">EM</div>
            <div><h2 id="directory-card-heading">People directory</h2><span>Step 1 · Employee records</span></div>
          </div>
          <p className="card-copy">
            Create, search, filter, update, deactivate, and reactivate employees while preserving employment periods and salary history.
          </p>
          <div className="card-footer">
            <Link to="/employees" className="primary-button inline-button link-button">
              Open employee directory
            </Link>
          </div>
        </section>

        <section className="account-card" aria-labelledby="components-card-heading">
          <div className="account-card-heading">
            <div className="account-avatar" aria-hidden="true">SC</div>
            <div><h2 id="components-card-heading">Salary components</h2><span>Step 2 · Earnings &amp; deductions</span></div>
          </div>
          <p className="card-copy">
            Configure fixed amounts and percentage rules, calculation bases (Basic or Gross), currencies, and partial-month proration.
          </p>
          <div className="card-footer">
            <Link to="/salary-components" className="primary-button inline-button link-button">
              Open salary components
            </Link>
          </div>
        </section>

        <section className="account-card" aria-labelledby="templates-card-heading">
          <div className="account-card-heading">
            <div className="account-avatar" aria-hidden="true">ST</div>
            <div><h2 id="templates-card-heading">Salary templates</h2><span>Step 3 · Reusable packages</span></div>
          </div>
          <p className="card-copy">
            Bundle active components per currency, adjust default amounts, and preview monthly Gross, Net, and CTC totals before assigning.
          </p>
          <div className="card-footer">
            <Link to="/salary-templates" className="primary-button inline-button link-button">
              Open salary templates
            </Link>
          </div>
        </section>

        <section className="account-card" aria-labelledby="fx-card-heading">
          <div className="account-card-heading">
            <div className="account-avatar" aria-hidden="true">FX</div>
            <div><h2 id="fx-card-heading">Currencies &amp; FX</h2><span>Step 4 · Rates &amp; USD conversion</span></div>
          </div>
          <p className="card-copy">
            Maintain supported currencies, record effective-dated exchange rates per 1 USD, and verify historical conversions.
          </p>
          <div className="card-footer">
            <Link to="/fx-rates" className="primary-button inline-button link-button">
              Open FX rates
            </Link>
          </div>
        </section>

        <section className="account-card" aria-labelledby="payroll-card-heading">
          <div className="account-card-heading">
            <div className="account-avatar" aria-hidden="true">PR</div>
            <div><h2 id="payroll-card-heading">Monthly payroll</h2><span>Step 5 · Proration &amp; finalization</span></div>
          </div>
          <p className="card-copy">
            Generate monthly salary drafts with calendar-day proration, inspect component breakdowns, and lock finalized payroll records.
          </p>
          <div className="card-footer">
            <Link to="/payroll" className="primary-button inline-button link-button">
              Open payroll
            </Link>
          </div>
        </section>

        <section className="account-card" aria-labelledby="analytics-card-heading">
          <div className="account-card-heading">
            <div className="account-avatar" aria-hidden="true">AN</div>
            <div><h2 id="analytics-card-heading">Salary analytics</h2><span>Step 6 · USD-normalized insights</span></div>
          </div>
          <p className="card-copy">
            Analyze finalized compensation totals, averages, medians, trends, and breakdowns across countries, departments, and components.
          </p>
          <div className="card-footer">
            <Link to="/analytics" className="primary-button inline-button link-button">
              Open analytics
            </Link>
          </div>
        </section>
      </div>
    </WorkspaceLayout>
  );
}
