import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { Select } from "../../../shared/components/Select";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import { useAuth } from "../../auth/state/auth-context";
import {
  PayrollApiError,
  payrollErrorMessage,
  type PayrollApi,
  type PayrollFilters,
} from "../api/payroll-api";
import {
  formatMoneyDisplay,
  generatePayrollFormSchema,
  type ListPayrollResult,
  type PayrollStatus,
} from "../schemas/payroll.schemas";

const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function getPreviousMonthDefaults(): { year: number; month: number } {
  const now = new Date();
  const month = now.getMonth();
  if (month === 0) {
    return { year: now.getFullYear() - 1, month: 12 };
  }
  return { year: now.getFullYear(), month };
}

export function PayrollPage({ api }: { api: PayrollApi }) {
  const { session, expireSession } = useAuth();
  const defaults = getPreviousMonthDefaults();

  const [periodYear, setPeriodYear] = useState(String(defaults.year));
  const [periodMonth, setPeriodMonth] = useState(String(defaults.month));
  const [paydayDay, setPaydayDay] = useState("5");
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState("");
  const [generateStatus, setGenerateStatus] = useState("");

  const [draftFilterYear, setDraftFilterYear] = useState("");
  const [draftFilterMonth, setDraftFilterMonth] = useState("");
  const [draftFilterStatus, setDraftFilterStatus] = useState("");
  const [draftSearch, setDraftSearch] = useState("");
  const [appliedFilters, setAppliedFilters] = useState<PayrollFilters>({ page: 1, pageSize: 25 });

  const [payrollData, setPayrollData] = useState<ListPayrollResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionStatus, setActionStatus] = useState("");
  const [busyRecordId, setBusyRecordId] = useState<string | null>(null);
  const [bulkFinalizing, setBulkFinalizing] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);

  const generateHeadingId = useId();
  const recordsHeadingId = useId();
  const genYearId = useId();
  const genMonthId = useId();
  const genPaydayId = useId();
  const filterYearId = useId();
  const filterMonthId = useId();
  const filterStatusId = useId();
  const filterSearchId = useId();

  useEffect(() => {
    if (!session) {
      return;
    }
    let cancelled = false;
    api.list(appliedFilters).then(
      (result) => {
        if (cancelled) {
          return;
        }
        setPayrollData(result);
        setLoadError("");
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
        setLoadError(payrollErrorMessage(error));
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [api, appliedFilters, expireSession, reloadCount, session]);

  async function handleGenerate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) {
      return;
    }
    setGenerateError("");
    setGenerateStatus("");
    const parsed = generatePayrollFormSchema.safeParse({
      periodYear: Number(periodYear),
      periodMonth: Number(periodMonth),
      paydayDay: Number(paydayDay),
    });
    if (!parsed.success) {
      setGenerateError(parsed.error.issues[0]?.message ?? "Check the payroll period inputs.");
      return;
    }

    setGenerating(true);
    try {
      const result = await api.generate(parsed.data);
      setGenerateStatus(
        `Payroll run complete (Payday ${result.paydayDate}): created ${result.createdCount}, recalculated ${result.recalculatedCount}, skipped ${result.skippedCount}.`,
      );
      setDraftFilterYear(String(parsed.data.periodYear));
      setDraftFilterMonth(String(parsed.data.periodMonth));
      setLoading(true);
      setAppliedFilters({
        periodYear: parsed.data.periodYear,
        periodMonth: parsed.data.periodMonth,
        page: 1,
        pageSize: 25,
      });
    } catch (error) {
      if (error instanceof PayrollApiError && error.status === 401) {
        expireSession();
        return;
      }
      setGenerateError(payrollErrorMessage(error));
    } finally {
      setGenerating(false);
    }
  }

  function handleFilterSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const yearNum = draftFilterYear.trim() ? Number(draftFilterYear.trim()) : undefined;
    const monthNum = draftFilterMonth ? Number(draftFilterMonth) : undefined;
    setLoading(true);
    setAppliedFilters({
      periodYear: yearNum && Number.isInteger(yearNum) ? yearNum : undefined,
      periodMonth: monthNum && Number.isInteger(monthNum) ? monthNum : undefined,
      status: draftFilterStatus ? (draftFilterStatus as PayrollStatus) : undefined,
      search: draftSearch.trim() || undefined,
      page: 1,
      pageSize: 25,
    });
  }

  async function handleRecalculate(id: string) {
    if (!session) {
      return;
    }
    setActionError("");
    setActionStatus("");
    setBusyRecordId(id);
    try {
      const updated = await api.recalculate(id);
      setActionStatus(`Recalculated draft for ${updated.employeeNameSnapshot}.`);
      setReloadCount((c) => c + 1);
    } catch (error) {
      if (error instanceof PayrollApiError && error.status === 401) {
        expireSession();
        return;
      }
      setActionError(payrollErrorMessage(error));
    } finally {
      setBusyRecordId(null);
    }
  }

  async function handleFinalize(id: string) {
    if (!session) {
      return;
    }
    setActionError("");
    setActionStatus("");
    setBusyRecordId(id);
    try {
      const finalized = await api.finalize(id);
      setActionStatus(`Finalized payroll for ${finalized.employeeNameSnapshot}.`);
      setReloadCount((c) => c + 1);
    } catch (error) {
      if (error instanceof PayrollApiError && error.status === 401) {
        expireSession();
        return;
      }
      setActionError(payrollErrorMessage(error));
    } finally {
      setBusyRecordId(null);
    }
  }

  async function handleBulkFinalize() {
    if (!session || !appliedFilters.periodYear || !appliedFilters.periodMonth) {
      return;
    }
    setActionError("");
    setActionStatus("");
    setBulkFinalizing(true);
    try {
      const result = await api.finalizePeriod({
        periodYear: appliedFilters.periodYear,
        periodMonth: appliedFilters.periodMonth,
      });
      setActionStatus(
        `Finalized ${result.finalizedCount} draft(s) for ${appliedFilters.periodYear}-${String(appliedFilters.periodMonth).padStart(2, "0")}.`,
      );
      setReloadCount((c) => c + 1);
    } catch (error) {
      if (error instanceof PayrollApiError && error.status === 401) {
        expireSession();
        return;
      }
      setActionError(payrollErrorMessage(error));
    } finally {
      setBulkFinalizing(false);
    }
  }

  function handleResetFilters() {
    setDraftFilterYear("");
    setDraftFilterMonth("");
    setDraftFilterStatus("");
    setDraftSearch("");
    setLoading(true);
    setAppliedFilters({ page: 1, pageSize: 25 });
  }

  const totalPages = payrollData ? Math.max(1, Math.ceil(payrollData.total / payrollData.pageSize)) : 1;

  return (
    <WorkspaceLayout>
      <div className="page-header-row">
        <div>
          <span className="section-tag"><span className="tag-line" />PAYROLL OPERATIONS</span>
          <h1>Monthly payroll</h1>
          <p className="workspace-description">
            Generate monthly salary drafts with calendar-day proration, review calculations, and lock finalized records.
          </p>
        </div>
      </div>

      <section className="panel-card" aria-labelledby={generateHeadingId}>
        <div className="panel-header">
          <h2 id={generateHeadingId}>Generate payroll</h2>
        </div>
        <p className="panel-helper">
          Generates or recalculates draft payroll for active employees using actual calendar-day proration. Payday (1–28) is scheduled in the following calendar month.
        </p>

        <form onSubmit={handleGenerate} noValidate>
          <div className="form-grid">
            <div className="field">
              <label htmlFor={genYearId}>Year</label>
              <input
                id={genYearId}
                type="text"
                inputMode="numeric"
                value={periodYear}
                onChange={(event) => setPeriodYear(event.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor={genMonthId}>Month</label>
              <Select
                id={genMonthId}
                value={periodMonth}
                onChange={(nextValue) => setPeriodMonth(nextValue)}
                options={monthNames.map((label, index) => ({
                  value: String(index + 1),
                  label: `${String(index + 1).padStart(2, "0")} — ${label}`,
                }))}
              />
            </div>

            <div className="field">
              <label htmlFor={genPaydayId}>Payday (1-28)</label>
              <input
                id={genPaydayId}
                type="text"
                inputMode="numeric"
                value={paydayDay}
                onChange={(event) => setPaydayDay(event.target.value)}
              />
            </div>
          </div>

          <div className="form-actions">
            <button type="submit" className="primary-button inline-button" disabled={generating}>
              {generating ? "Generating payroll..." : "Generate payroll"}
            </button>
          </div>
        </form>

        {generateError ? (
          <div role="alert" className="form-alert">
            {generateError}
          </div>
        ) : null}
        {generateStatus ? (
          <div role="status" className="form-success">
            {generateStatus}
          </div>
        ) : null}
      </section>

      <section className="panel-card" aria-labelledby={recordsHeadingId}>
        <div className="panel-header">
          <h2 id={recordsHeadingId}>Payroll records</h2>
          {appliedFilters.periodYear &&
          appliedFilters.periodMonth &&
          payrollData &&
          payrollData.draftCount > 0 ? (
            <button
              type="button"
              className="secondary-button inline-button"
              disabled={bulkFinalizing}
              onClick={handleBulkFinalize}
            >
              {bulkFinalizing ? "Finalizing..." : `Finalize period drafts (${payrollData.draftCount})`}
            </button>
          ) : null}
        </div>

        <form className="filter-grid section-form-block" onSubmit={handleFilterSubmit}>
          <div className="field">
            <label htmlFor={filterYearId}>Period year</label>
            <input
              id={filterYearId}
              type="text"
              inputMode="numeric"
              placeholder="All years"
              value={draftFilterYear}
              onChange={(event) => setDraftFilterYear(event.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor={filterMonthId}>Period month</label>
            <Select
              id={filterMonthId}
              value={draftFilterMonth}
              onChange={(nextValue) => setDraftFilterMonth(nextValue)}
              options={[
                { value: "", label: "All months" },
                ...monthNames.map((label, index) => ({
                  value: String(index + 1),
                  label: `${String(index + 1).padStart(2, "0")} — ${label}`,
                })),
              ]}
            />
          </div>

          <div className="field">
            <label htmlFor={filterStatusId}>Status</label>
            <Select
              id={filterStatusId}
              value={draftFilterStatus}
              onChange={(nextValue) => setDraftFilterStatus(nextValue)}
              options={[
                { value: "", label: "All statuses" },
                { value: "DRAFT", label: "Draft" },
                { value: "FINALIZED", label: "Finalized" },
              ]}
            />
          </div>

          <div className="field">
            <label htmlFor={filterSearchId}>Search employee</label>
            <input
              id={filterSearchId}
              type="search"
              placeholder="Name or code"
              value={draftSearch}
              onChange={(event) => setDraftSearch(event.target.value)}
            />
          </div>

          <div className="filter-actions">
            <button type="submit" className="primary-button inline-button">
              Apply filters
            </button>
            <button type="button" className="secondary-button" onClick={handleResetFilters}>
              Reset
            </button>
          </div>
        </form>

        {loadError ? (
          <div role="alert" className="form-alert">
            {loadError}
          </div>
        ) : null}
        {actionError ? (
          <div role="alert" className="form-alert">
            {actionError}
          </div>
        ) : null}
        {actionStatus ? <div className="form-success">{actionStatus}</div> : null}

        {loading || !payrollData ? (
          <p className="directory-summary">Loading payroll records...</p>
        ) : payrollData.items.length === 0 ? (
          <p className="directory-summary">No payroll records match the current filters.</p>
        ) : (
          <>
            <p className="directory-summary">
              {payrollData.total} record(s) — {payrollData.draftCount} draft, {payrollData.finalizedCount} finalized
            </p>
            <div className="table-scroll table-scroll-records">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Period</th>
                    <th>Days</th>
                    <th>Gross</th>
                    <th>Net</th>
                    <th>USD Net</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {payrollData.items.map((record) => (
                    <tr key={record.id}>
                      <td>
                        <div className="table-link">{record.employeeNameSnapshot}</div>
                        <div className="cell-subtext">{record.employeeCodeSnapshot}</div>
                      </td>
                      <td className="mono-cell">
                        {record.periodYear}-{String(record.periodMonth).padStart(2, "0")}
                        <div className="cell-subtext">Payday {record.paydayDate}</div>
                      </td>
                      <td className="mono-cell">
                        {record.eligibleDays} / {record.calendarDaysInMonth}
                      </td>
                      <td className="mono-cell">
                        {record.currencyCode} {formatMoneyDisplay(record.grossAmount)}
                      </td>
                      <td className="mono-cell">
                        {record.currencyCode} {formatMoneyDisplay(record.netAmount)}
                      </td>
                      <td className="mono-cell">
                        {record.netUsd ? `USD ${formatMoneyDisplay(record.netUsd)}` : "FX unavailable"}
                      </td>
                      <td className="nowrap-cell">
                        <span
                          className={`status-pill ${
                            record.status === "FINALIZED" ? "active" : "draft"
                          }`}
                        >
                          {record.status === "FINALIZED" ? "Finalized" : "Draft"}
                        </span>
                      </td>
                      <td className="nowrap-cell">
                        <div className="table-actions-row">
                          <Link
                            to={`/payroll/${record.id}`}
                            className="secondary-button compact-button link-button"
                          >
                            View
                          </Link>
                          {record.status === "DRAFT" ? (
                            <>
                              <button
                                type="button"
                                className="secondary-button compact-button"
                                disabled={busyRecordId === record.id}
                                onClick={() => handleRecalculate(record.id)}
                              >
                                Recalculate
                              </button>
                              <button
                                type="button"
                                className="primary-button compact-button"
                                disabled={busyRecordId === record.id}
                                onClick={() => handleFinalize(record.id)}
                              >
                                Finalize
                              </button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 ? (
              <div className="pagination-bar">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={payrollData.page <= 1}
                  onClick={() => {
                    setLoading(true);
                    setAppliedFilters((current) => ({ ...current, page: Math.max(1, (current.page ?? 1) - 1) }));
                  }}
                >
                  Previous
                </button>
                <span>
                  Page {payrollData.page} of {totalPages}
                </span>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={payrollData.page >= totalPages}
                  onClick={() => {
                    setLoading(true);
                    setAppliedFilters((current) => ({ ...current, page: (current.page ?? 1) + 1 }));
                  }}
                >
                  Next
                </button>
              </div>
            ) : null}
          </>
        )}
      </section>
    </WorkspaceLayout>
  );
}
