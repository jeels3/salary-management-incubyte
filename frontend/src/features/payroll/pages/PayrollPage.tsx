import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { Select } from "../../../shared/components/Select";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import { useAuth } from "../../auth/state/auth-context";
import type { EmployeeApi } from "../../employees/api/employee-api";
import type { Employee } from "../../employees/schemas/employee.schemas";
import {
  PayrollApiError,
  payrollErrorMessage,
  type PayrollApi,
  type PayrollFilters,
} from "../api/payroll-api";
import {
  formatMoneyDisplay,
  generatePayrollFormSchema,
  recordUnpaidLeaveDatesFormSchema,
  type ListPayrollResult,
  type ListUnpaidLeaveEntriesResult,
  type PayrollRun,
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

export function PayrollPage({ api, employeeApi }: { api: PayrollApi; employeeApi?: EmployeeApi }) {
  const { session, expireSession } = useAuth();
  const defaults = getPreviousMonthDefaults();

  const [periodYear, setPeriodYear] = useState(String(defaults.year));
  const [periodMonth, setPeriodMonth] = useState(String(defaults.month));
  const [paydayDay, setPaydayDay] = useState("5");
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState("");
  const [generateStatus, setGenerateStatus] = useState("");
  const [activeRun, setActiveRun] = useState<PayrollRun | null>(null);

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

  const [unpaidLeaves, setUnpaidLeaves] = useState<ListUnpaidLeaveEntriesResult | null>(null);
  const [leaveEmployees, setLeaveEmployees] = useState<Employee[]>([]);
  const [leaveEmployeeSearch, setLeaveEmployeeSearch] = useState("");
  const [leaveEmployeeId, setLeaveEmployeeId] = useState("");
  const defaultLeaveDate = `${defaults.year}-${String(defaults.month).padStart(2, "0")}-01`;
  const [leaveStartDate, setLeaveStartDate] = useState(defaultLeaveDate);
  const [leaveEndDate, setLeaveEndDate] = useState("");
  const [leavePortion, setLeavePortion] = useState<"1" | "0.5">("1");
  const [leaveReason, setLeaveReason] = useState("");
  const [leaveSaving, setLeaveSaving] = useState(false);
  const [leaveError, setLeaveError] = useState("");
  const [leaveStatus, setLeaveStatus] = useState("");

  const generateHeadingId = useId();
  const recordsHeadingId = useId();
  const unpaidLeaveHeadingId = useId();
  const genYearId = useId();
  const genMonthId = useId();
  const genPaydayId = useId();
  const filterYearId = useId();
  const filterMonthId = useId();
  const filterStatusId = useId();
  const filterSearchId = useId();
  const leaveEmpSearchId = useId();
  const leaveEmpId = useId();
  const leaveStartId = useId();
  const leaveEndId = useId();
  const leavePortionId = useId();
  const leaveReasonId = useId();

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

  useEffect(() => {
    if (!session) {
      return;
    }
    let cancelled = false;
    api
      .listUnpaidLeaveEntries({
        periodYear: appliedFilters.periodYear,
        periodMonth: appliedFilters.periodMonth,
        search: appliedFilters.search,
        page: 1,
        pageSize: 50,
      })
      .then(
        (result) => {
          if (!cancelled) {
            setUnpaidLeaves(result);
          }
        },
        (error) => {
          if (cancelled) {
            return;
          }
          if (error instanceof PayrollApiError && error.status === 401) {
            expireSession();
          }
        },
      );
    return () => {
      cancelled = true;
    };
  }, [api, appliedFilters.periodMonth, appliedFilters.periodYear, appliedFilters.search, expireSession, reloadCount, session]);

  useEffect(() => {
    if (!session || !employeeApi) {
      return;
    }
    let cancelled = false;
    employeeApi
      .list({
        status: "ACTIVE",
        search: leaveEmployeeSearch.trim() || undefined,
        sortBy: "employeeCode",
        sortOrder: "asc",
        page: 1,
        pageSize: 50,
      })
      .then(
        (result) => {
          if (!cancelled) {
            setLeaveEmployees(result.items);
            setLeaveEmployeeId((current) =>
              result.items.some((item) => item.id === current) ? current : (result.items[0]?.id ?? ""),
            );
          }
        },
        () => {
          if (!cancelled) {
            setLeaveEmployees([]);
          }
        },
      );
    return () => {
      cancelled = true;
    };
  }, [employeeApi, leaveEmployeeSearch, session]);

  useEffect(() => {
    if (!session || !activeRun || (activeRun.status !== "QUEUED" && activeRun.status !== "RUNNING")) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api.getRun(activeRun.id).then(
        (nextRun) => {
          if (cancelled) {
            return;
          }
          setActiveRun(nextRun);
          if (nextRun.status === "RUNNING") {
            setGenerateStatus(
              `Processing payroll batches (${nextRun.completedBatches} of ${nextRun.totalBatches})...`,
            );
          } else if (nextRun.status === "COMPLETED") {
            setGenerating(false);
            setGenerateStatus(
              `Payroll run complete (Payday ${nextRun.paydayDate}): created ${nextRun.createdCount}, recalculated ${nextRun.recalculatedCount}, skipped ${nextRun.skippedCount}.`,
            );
            setDraftFilterYear(String(nextRun.periodYear));
            setDraftFilterMonth(String(nextRun.periodMonth));
            setLoading(true);
            setAppliedFilters({
              periodYear: nextRun.periodYear,
              periodMonth: nextRun.periodMonth,
              page: 1,
              pageSize: 25,
            });
            setReloadCount((c) => c + 1);
          } else if (nextRun.status === "FAILED") {
            setGenerating(false);
            setGenerateStatus("");
            setGenerateError(nextRun.errorMessage ?? "Payroll generation run failed.");
          }
        },
        (error) => {
          if (cancelled) {
            return;
          }
          setGenerating(false);
          if (error instanceof PayrollApiError && error.status === 401) {
            expireSession();
            return;
          }
          setGenerateError(payrollErrorMessage(error));
        },
      );
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeRun, api, expireSession, session]);

  async function handleGenerate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) {
      return;
    }
    setGenerateError("");
    setGenerateStatus("");
    setActiveRun(null);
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
      const queuedRun = await api.generate(parsed.data);
      setActiveRun(queuedRun);
      setGenerateStatus("Payroll generation queued. Waiting for workers...");
    } catch (error) {
      setGenerating(false);
      if (error instanceof PayrollApiError && error.status === 401) {
        expireSession();
        return;
      }
      setGenerateError(payrollErrorMessage(error));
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

  async function handleSaveUnpaidLeave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) {
      return;
    }
    setLeaveError("");
    setLeaveStatus("");
    if (!leaveEmployeeId) {
      setLeaveError("Select an employee.");
      return;
    }
    const parsed = recordUnpaidLeaveDatesFormSchema.safeParse({
      startDate: leaveStartDate,
      endDate: leaveEndDate || undefined,
      leavePortion,
      reason: leaveReason,
    });
    if (!parsed.success) {
      setLeaveError(parsed.error.issues[0]?.message ?? "Check the unpaid leave inputs.");
      return;
    }
    setLeaveSaving(true);
    try {
      const saved = await api.recordUnpaidLeaveDates({
        employeeId: leaveEmployeeId,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate || undefined,
        leavePortion: parsed.data.leavePortion,
        reason: parsed.data.reason || null,
      });
      const first = saved[0];
      setLeaveStatus(
        saved.length === 1 && first
          ? `Saved unpaid leave on ${first.leaveDate} (${first.leavePortion} day) for ${first.employeeName}.`
          : `Saved ${saved.length} unpaid leave date(s) for ${first?.employeeName ?? "employee"}.`,
      );
      setLeaveEndDate("");
      setLeaveReason("");
      setReloadCount((c) => c + 1);
    } catch (error) {
      if (error instanceof PayrollApiError && error.status === 401) {
        expireSession();
        return;
      }
      setLeaveError(payrollErrorMessage(error));
    } finally {
      setLeaveSaving(false);
    }
  }

  async function handleRemoveUnpaidLeave(employeeId: string, leaveDate: string) {
    if (!session) {
      return;
    }
    setLeaveError("");
    setLeaveStatus("");
    setLeaveSaving(true);
    try {
      await api.deleteUnpaidLeaveEntry(employeeId, leaveDate);
      setLeaveStatus(`Removed unpaid leave on ${leaveDate}.`);
      setReloadCount((c) => c + 1);
    } catch (error) {
      if (error instanceof PayrollApiError && error.status === 401) {
        expireSession();
        return;
      }
      setLeaveError(payrollErrorMessage(error));
    } finally {
      setLeaveSaving(false);
    }
  }

  const totalPages = payrollData ? Math.max(1, Math.ceil(payrollData.total / payrollData.pageSize)) : 1;

  return (
    <WorkspaceLayout>
      <section className="panel-card payroll-generate-card" aria-labelledby={generateHeadingId}>
        <div className="fx-tester-header">
          <h2 id={generateHeadingId}>Generate payroll</h2>
          <p className="fx-tester-helper">
            Calendar-day proration for active employees; payday (1–28) is in the following month.
          </p>
        </div>

        <form onSubmit={handleGenerate} noValidate>
          <div className="payroll-generate-row">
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

            <button type="submit" className="primary-button inline-button" disabled={generating}>
              {generating ? "Generating..." : "Generate payroll"}
            </button>
          </div>
        </form>

        {generateError ? (
          <div role="alert" className="form-alert" style={{ marginTop: "12px", marginBottom: 0 }}>
            {generateError}
          </div>
        ) : null}
        {generateStatus ? (
          <div role="status" className="form-success" style={{ marginTop: "12px", marginBottom: 0 }}>
            {generateStatus}
          </div>
        ) : null}
        {activeRun && activeRun.skipped.length > 0 ? (
          <div style={{ marginTop: "12px" }}>
            <p className="directory-summary" style={{ marginBottom: "8px" }}>
              Skipped employees ({activeRun.skipped.length})
            </p>
            <div className="table-scroll table-scroll-bounded">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Reason</th>
                    <th>Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {activeRun.skipped.map((entry) => (
                    <tr key={`${entry.employeeId}-${entry.reason}`}>
                      <td>
                        <div className="table-link">{entry.employeeName}</div>
                        <div className="cell-subtext">{entry.employeeCode}</div>
                      </td>
                      <td className="mono-cell">{entry.reason}</td>
                      <td>{entry.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </section>

      <section className="panel-card payroll-records-card" aria-labelledby={recordsHeadingId}>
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
                        {record.paidDays} / {record.calendarDaysInMonth}
                        {record.unpaidLeaveDays !== "0" ? (
                          <div className="cell-subtext">
                            {record.unpaidLeaveDays} unpaid (of {record.eligibleDays})
                          </div>
                        ) : null}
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
                          ) : (
                            <Link
                              to={`/payroll/${record.id}/salary-slip`}
                              className="secondary-button compact-button link-button"
                            >
                              Salary slip
                            </Link>
                          )}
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

      <section className="panel-card" aria-labelledby={unpaidLeaveHeadingId}>
        <div className="fx-tester-header">
          <h2 id={unpaidLeaveHeadingId}>Unpaid leave deductions</h2>
          <p className="fx-tester-helper">
            Record unpaid leave by calendar date (full day or half day, or a multi-day range) for unfinalized periods. Existing drafts recalculate automatically.
          </p>
        </div>

        {employeeApi ? (
          <form onSubmit={handleSaveUnpaidLeave} className="section-form-block" noValidate>
            <div className="payroll-generate-row">
              <div className="field">
                <label htmlFor={leaveEmpSearchId}>Find employee</label>
                <input
                  id={leaveEmpSearchId}
                  type="search"
                  placeholder="Code or name"
                  value={leaveEmployeeSearch}
                  onChange={(event) => setLeaveEmployeeSearch(event.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor={leaveEmpId}>Employee</label>
                <Select
                  id={leaveEmpId}
                  value={leaveEmployeeId}
                  onChange={(nextValue) => setLeaveEmployeeId(nextValue)}
                  options={
                    leaveEmployees.length > 0
                      ? leaveEmployees.map((emp) => ({
                          value: emp.id,
                          label: `${emp.employeeCode} — ${emp.fullName}`,
                        }))
                      : [{ value: "", label: "No matching active employees" }]
                  }
                />
              </div>

              <div className="field">
                <label htmlFor={leaveStartId}>Start date</label>
                <input
                  id={leaveStartId}
                  type="date"
                  value={leaveStartDate}
                  onChange={(event) => setLeaveStartDate(event.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor={leaveEndId}>End date (optional)</label>
                <input
                  id={leaveEndId}
                  type="date"
                  value={leaveEndDate}
                  onChange={(event) => {
                    const nextEnd = event.target.value;
                    setLeaveEndDate(nextEnd);
                    if (nextEnd && nextEnd !== leaveStartDate) {
                      setLeavePortion("1");
                    }
                  }}
                />
              </div>

              <div className="field">
                <label htmlFor={leavePortionId}>Duration</label>
                <Select
                  id={leavePortionId}
                  value={leaveEndDate && leaveEndDate !== leaveStartDate ? "1" : leavePortion}
                  disabled={Boolean(leaveEndDate && leaveEndDate !== leaveStartDate)}
                  onChange={(nextValue) => setLeavePortion(nextValue as "1" | "0.5")}
                  options={[
                    { value: "1", label: "Full day (1)" },
                    { value: "0.5", label: "Half day (0.5)" },
                  ]}
                />
              </div>

              <div className="field">
                <label htmlFor={leaveReasonId}>Reason</label>
                <input
                  id={leaveReasonId}
                  type="text"
                  maxLength={255}
                  placeholder="Optional note"
                  value={leaveReason}
                  onChange={(event) => setLeaveReason(event.target.value)}
                />
              </div>

              <button type="submit" className="primary-button inline-button" disabled={leaveSaving}>
                {leaveSaving ? "Saving..." : "Save unpaid leave"}
              </button>
            </div>
          </form>
        ) : null}

        {leaveError ? (
          <div role="alert" className="form-alert">
            {leaveError}
          </div>
        ) : null}
        {leaveStatus ? (
          <div role="status" className="form-success">
            {leaveStatus}
          </div>
        ) : null}

        {!unpaidLeaves || unpaidLeaves.items.length === 0 ? (
          <p className="directory-summary" style={{ marginBottom: 0 }}>
            No unpaid leave dates recorded for the current filters.
          </p>
        ) : (
          <div className="table-scroll table-scroll-bounded">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Leave date</th>
                  <th>Period</th>
                  <th>Duration</th>
                  <th>Reason</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {unpaidLeaves.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="table-link">{item.employeeName}</div>
                      <div className="cell-subtext">{item.employeeCode}</div>
                    </td>
                    <td className="mono-cell">{item.leaveDate}</td>
                    <td className="mono-cell">
                      {item.periodYear}-{String(item.periodMonth).padStart(2, "0")}
                    </td>
                    <td className="mono-cell">
                      {item.leavePortion === "0.5" ? "Half day (0.5)" : "Full day (1)"}
                    </td>
                    <td>{item.reason ?? "—"}</td>
                    <td className="nowrap-cell">
                      <button
                        type="button"
                        className="secondary-button compact-button"
                        disabled={leaveSaving}
                        onClick={() => void handleRemoveUnpaidLeave(item.employeeId, item.leaveDate)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </WorkspaceLayout>
  );
}
