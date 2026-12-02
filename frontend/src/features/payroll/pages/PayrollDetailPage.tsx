import { useEffect, useId, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import { useAuth } from "../../auth/state/auth-context";
import { PayrollApiError, payrollErrorMessage, type PayrollApi } from "../api/payroll-api";
import {
  formatMoneyDisplay,
  paydayUpdateFormSchema,
  type PayrollRecord,
} from "../schemas/payroll.schemas";

const categoryLabels: Record<string, string> = {
  EARNING: "Earning",
  DEDUCTION: "Deduction",
  EMPLOYER_CONTRIBUTION: "Employer contribution",
};

const categoryBadgeClasses: Record<string, string> = {
  EARNING: "category-badge earning",
  DEDUCTION: "category-badge deduction",
  EMPLOYER_CONTRIBUTION: "category-badge contribution",
};

export function PayrollDetailPage({ api }: { api: PayrollApi }) {
  const { id = "" } = useParams();
  const { session, expireSession } = useAuth();
  const [record, setRecord] = useState<PayrollRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [paydayInput, setPaydayInput] = useState("5");
  const [busy, setBusy] = useState(false);

  const paydayId = useId();

  useEffect(() => {
    if (!session || !id) {
      return;
    }
    let cancelled = false;
    api.getById(id).then(
      (loaded) => {
        if (cancelled) {
          return;
        }
        setRecord(loaded);
        setPaydayInput(String(loaded.paydayDay));
        setErrorMessage("");
        setLoading(false);
      },
      (error) => {
        if (cancelled) {
          return;
        }
        if (error instanceof PayrollApiError && error.status === 401) {
          expireSession();
          return;
        }
        setErrorMessage(payrollErrorMessage(error));
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [api, expireSession, id, session]);

  async function handleUpdatePayday(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !record || record.status === "FINALIZED") {
      return;
    }
    setErrorMessage("");
    setStatusMessage("");
    const parsed = paydayUpdateFormSchema.safeParse({ paydayDay: Number(paydayInput) });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? "Payday must be between 1 and 28.");
      return;
    }
    setBusy(true);
    try {
      const updated = await api.updatePayday(record.id, parsed.data.paydayDay);
      setRecord(updated);
      setStatusMessage(`Updated payday to ${updated.paydayDate}.`);
    } catch (error) {
      if (error instanceof PayrollApiError && error.status === 401) {
        expireSession();
        return;
      }
      setErrorMessage(payrollErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleRecalculate() {
    if (!session || !record || record.status === "FINALIZED") {
      return;
    }
    setErrorMessage("");
    setStatusMessage("");
    setBusy(true);
    try {
      const updated = await api.recalculate(record.id);
      setRecord(updated);
      setStatusMessage("Draft payroll recalculated from the active salary structure.");
    } catch (error) {
      if (error instanceof PayrollApiError && error.status === 401) {
        expireSession();
        return;
      }
      setErrorMessage(payrollErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleFinalize() {
    if (!session || !record || record.status === "FINALIZED") {
      return;
    }
    setErrorMessage("");
    setStatusMessage("");
    setBusy(true);
    try {
      const finalized = await api.finalize(record.id);
      setRecord(finalized);
      setStatusMessage("Payroll record finalized and locked.");
    } catch (error) {
      if (error instanceof PayrollApiError && error.status === 401) {
        expireSession();
        return;
      }
      setErrorMessage(payrollErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkspaceLayout>
      <div className="back-row">
        <Link to="/payroll" className="back-link">
          ← Back to payroll
        </Link>
      </div>
      <div className="page-header-row">
        <div>
          <span className="section-tag"><span className="tag-line" />PAYROLL RECORD</span>
          <h1>
            {record
              ? `${record.employeeNameSnapshot} (${record.employeeCodeSnapshot})`
              : "Payroll record"}
          </h1>
          {record ? (
            <p className="workspace-description">
              {record.periodYear}-{String(record.periodMonth).padStart(2, "0")} • {record.countrySnapshot} •{" "}
              {record.departmentSnapshot} • Eligible {record.eligibleDays} / {record.calendarDaysInMonth} days
            </p>
          ) : null}
        </div>
        {record ? (
          <span
            className={`status-pill ${
              record.status === "FINALIZED" ? "active" : "draft"
            }`}
          >
            {record.status === "FINALIZED" ? "Finalized" : "Draft"}
          </span>
        ) : null}
      </div>

      {errorMessage ? (
        <div role="alert" className="form-alert">
          {errorMessage}
        </div>
      ) : null}
      {statusMessage ? (
        <div role="status" className="form-success">
          {statusMessage}
        </div>
      ) : null}

      {loading ? (
        <p className="directory-summary">Loading payroll record...</p>
      ) : !record ? null : (
        <>
          <section className="panel-card" aria-label="Payroll summary">
            <h2>Summary</h2>
            <div className="kpi-grid">
              <div className="kpi-card">
                <div className="kpi-label">Gross salary</div>
                <div className="kpi-value">
                  {record.currencyCode} {formatMoneyDisplay(record.grossAmount)}
                </div>
                <div className="kpi-sub">
                  {record.grossUsd ? `USD ${formatMoneyDisplay(record.grossUsd)}` : "USD FX unavailable"}
                </div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Deductions</div>
                <div className="kpi-value">
                  {record.currencyCode} {formatMoneyDisplay(record.deductionsAmount)}
                </div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Net salary</div>
                <div className="kpi-value">
                  {record.currencyCode} {formatMoneyDisplay(record.netAmount)}
                </div>
                {record.netUsd ? (
                  <div className="kpi-sub">USD {formatMoneyDisplay(record.netUsd)}</div>
                ) : null}
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Employer contributions</div>
                <div className="kpi-value">
                  {record.currencyCode} {formatMoneyDisplay(record.employerContributionsAmount)}
                </div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Simplified CTC</div>
                <div className="kpi-value">
                  {record.currencyCode} {formatMoneyDisplay(record.ctcAmount)}
                </div>
                {record.ctcUsd ? (
                  <div className="kpi-sub">USD {formatMoneyDisplay(record.ctcUsd)}</div>
                ) : null}
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Payday &amp; FX</div>
                <div className="kpi-value">{record.paydayDate}</div>
                <div className="kpi-sub">
                  {record.appliedFxRate ? `1 USD = ${record.appliedFxRate} ${record.currencyCode}` : "No FX rate"}
                </div>
              </div>
            </div>

            {record.status === "DRAFT" ? (
              <form onSubmit={handleUpdatePayday} className="draft-toolbar" noValidate>
                <div className="field">
                  <label htmlFor={paydayId}>Payday (1-28)</label>
                  <input
                    id={paydayId}
                    type="text"
                    inputMode="numeric"
                    value={paydayInput}
                    onChange={(event) => setPaydayInput(event.target.value)}
                  />
                </div>
                <button type="submit" className="secondary-button inline-button" disabled={busy}>
                  Update payday
                </button>
                <button
                  type="button"
                  className="secondary-button inline-button"
                  disabled={busy}
                  onClick={handleRecalculate}
                >
                  Recalculate draft
                </button>
                <button
                  type="button"
                  className="primary-button inline-button"
                  disabled={busy}
                  onClick={handleFinalize}
                >
                  Finalize record
                </button>
              </form>
            ) : (
              <p className="directory-summary" style={{ marginBottom: 0 }}>
                Finalized at {record.finalizedAt?.slice(0, 10) ?? ""}. Finalized payroll records are immutable.
              </p>
            )}
          </section>

          <section className="panel-card" aria-label="Component breakdown">
            <h2>Component breakdown</h2>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Component</th>
                    <th>Category</th>
                    <th>Type</th>
                    <th>Proratable</th>
                    <th>Configured</th>
                    <th>Base</th>
                    <th>Calculated</th>
                    <th>USD</th>
                  </tr>
                </thead>
                <tbody>
                  {record.components.map((component) => (
                    <tr key={component.id}>
                      <td className="mono-cell">{component.componentCode}</td>
                      <td><strong>{component.componentName}</strong></td>
                      <td className="nowrap-cell">
                        <span className={categoryBadgeClasses[component.category] ?? "category-badge"}>
                          {categoryLabels[component.category] ?? component.category}
                        </span>
                      </td>
                      <td className="nowrap-cell">
                        {component.calculationType === "FIXED"
                          ? "Fixed"
                          : `Percent of ${component.percentageBasis ?? "BASIC"}`}
                      </td>
                      <td className="nowrap-cell">{component.isProratable ? "Yes" : "No"}</td>
                      <td className="mono-cell">{component.configuredValue}</td>
                      <td className="mono-cell">{formatMoneyDisplay(component.baseAmount)}</td>
                      <td className="mono-cell">
                        {record.currencyCode} {formatMoneyDisplay(component.calculatedAmount)}
                      </td>
                      <td className="mono-cell">
                        {component.calculatedAmountUsd
                          ? `USD ${formatMoneyDisplay(component.calculatedAmountUsd)}`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </WorkspaceLayout>
  );
}
