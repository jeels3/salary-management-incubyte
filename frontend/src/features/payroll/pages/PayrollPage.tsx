import { useId, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Select } from "../../../shared/components/Select";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import { analyticsKeys, payrollKeys } from "../../../shared/api/query-keys";
import { useAuth } from "../../auth/state/auth-context";
import type { EmployeeApi } from "../../employees/api/employee-api";
import { employeeListQueryOptions } from "../../employees/api/employee-queries";
import {
  payrollErrorMessage,
  type PayrollApi,
  type PayrollFilters,
} from "../api/payroll-api";
import {
  payrollListQueryOptions,
  payrollRunQueryOptions,
  unpaidLeaveEntriesQueryOptions,
  useDeleteUnpaidLeaveMutation,
  useFinalizePayrollMutation,
  useFinalizePayrollPeriodMutation,
  useGeneratePayrollMutation,
  useRecalculatePayrollMutation,
  useRecordUnpaidLeaveMutation,
} from "../api/payroll-queries";
import {
  formatMoneyDisplay,
  generatePayrollFormSchema,
  recordUnpaidLeaveDatesFormSchema,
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
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const defaults = getPreviousMonthDefaults();

  const [periodYear, setPeriodYear] = useState(String(defaults.year));
  const [periodMonth, setPeriodMonth] = useState(String(defaults.month));
  const [paydayDay, setPaydayDay] = useState("5");
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [generateValidationError, setGenerateValidationError] = useState("");
  const handledRunIdRef = useRef<string | null>(null);

  const [draftFilterYear, setDraftFilterYear] = useState("");
  const [draftFilterMonth, setDraftFilterMonth] = useState("");
  const [draftFilterStatus, setDraftFilterStatus] = useState("");
  const [draftSearch, setDraftSearch] = useState("");
  const [appliedFilters, setAppliedFilters] = useState<PayrollFilters>({ page: 1, pageSize: 25 });

  const [actionError, setActionError] = useState("");
  const [actionStatus, setActionStatus] = useState("");

  const [leaveEmployeeSearch, setLeaveEmployeeSearch] = useState("");
  const [leaveEmployeeId, setLeaveEmployeeId] = useState("");
  const defaultLeaveDate = `${defaults.year}-${String(defaults.month).padStart(2, "0")}-01`;
  const [leaveStartDate, setLeaveStartDate] = useState(defaultLeaveDate);
  const [leaveEndDate, setLeaveEndDate] = useState("");
  const [leavePortion, setLeavePortion] = useState<"1" | "0.5">("1");
  const [leaveReason, setLeaveReason] = useState("");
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

  const payrollQuery = useQuery(
    payrollListQueryOptions(api, appliedFilters, Boolean(session)),
  );
  const unpaidLeavesQuery = useQuery(
    unpaidLeaveEntriesQueryOptions(
      api,
      {
        periodYear: appliedFilters.periodYear,
        periodMonth: appliedFilters.periodMonth,
        search: appliedFilters.search,
        page: 1,
        pageSize: 50,
      },
      Boolean(session),
    ),
  );
  const leaveEmployeesQuery = useQuery({
    ...employeeListQueryOptions(
      employeeApi as EmployeeApi,
      {
        status: "ACTIVE",
        search: leaveEmployeeSearch.trim() || undefined,
        sortBy: "employeeCode",
        sortOrder: "asc",
        page: 1,
        pageSize: 50,
      },
      Boolean(session && employeeApi),
    ),
  });
  function applyCompletedRun(nextRun: PayrollRun) {
    if (nextRun.status !== "COMPLETED" || handledRunIdRef.current === nextRun.id) {
      return;
    }
    handledRunIdRef.current = nextRun.id;
    setDraftFilterYear(String(nextRun.periodYear));
    setDraftFilterMonth(String(nextRun.periodMonth));
    setAppliedFilters({
      periodYear: nextRun.periodYear,
      periodMonth: nextRun.periodMonth,
      page: 1,
      pageSize: 25,
    });
    void queryClient.invalidateQueries({ queryKey: payrollKeys.lists() });
    void queryClient.invalidateQueries({ queryKey: payrollKeys.unpaidLeaves() });
    void queryClient.invalidateQueries({ queryKey: analyticsKeys.all });
  }

  const runOptions = payrollRunQueryOptions(api, activeRunId, Boolean(session));
  const runQuery = useQuery({
    ...runOptions,
    queryFn: async () => {
      const nextRun = await api.getRun(activeRunId ?? "");
      applyCompletedRun(nextRun);
      return nextRun;
    },
  });

  const generateMutation = useGeneratePayrollMutation(api);
  const recalculateMutation = useRecalculatePayrollMutation(api);
  const finalizeMutation = useFinalizePayrollMutation(api);
  const finalizePeriodMutation = useFinalizePayrollPeriodMutation(api);
  const recordLeaveMutation = useRecordUnpaidLeaveMutation(api);
  const deleteLeaveMutation = useDeleteUnpaidLeaveMutation(api);

  const payrollData = payrollQuery.data ?? null;
  const loading = payrollQuery.isPending;
  const loadError = payrollQuery.isError ? payrollErrorMessage(payrollQuery.error) : "";
  const unpaidLeaves = unpaidLeavesQuery.data ?? null;
  const leaveEmployees = leaveEmployeesQuery.data?.items ?? [];
  const selectedLeaveEmployeeId =
    leaveEmployeeId && leaveEmployees.some((item) => item.id === leaveEmployeeId)
      ? leaveEmployeeId
      : (leaveEmployees[0]?.id ?? "");

  const activeRun = activeRunId ? (runQuery.data ?? null) : null;
  const generating =
    generateMutation.isPending ||
    activeRun?.status === "QUEUED" ||
    activeRun?.status === "RUNNING";
  const busyRecordId = recalculateMutation.isPending
    ? recalculateMutation.variables
    : finalizeMutation.isPending
      ? finalizeMutation.variables
      : null;
  const bulkFinalizing = finalizePeriodMutation.isPending;
  const leaveSaving = recordLeaveMutation.isPending || deleteLeaveMutation.isPending;

  const generateError =
    generateValidationError ||
    (generateMutation.isError ? payrollErrorMessage(generateMutation.error) : "") ||
    (runQuery.isError ? payrollErrorMessage(runQuery.error) : "") ||
    (activeRun?.status === "FAILED"
      ? (activeRun.errorMessage ?? "Payroll generation run failed.")
      : "");

  const liveGenerateStatus =
    activeRun?.status === "QUEUED"
      ? "Payroll generation queued. Waiting for workers..."
      : activeRun?.status === "RUNNING"
        ? `Processing payroll batches (${activeRun.completedBatches} of ${activeRun.totalBatches})...`
        : activeRun?.status === "COMPLETED"
          ? `Payroll run complete (Payday ${activeRun.paydayDate}): created ${activeRun.createdCount}, recalculated ${activeRun.recalculatedCount}, skipped ${activeRun.skippedCount}.`
          : "";

  async function handleGenerate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) {
      return;
    }
    setGenerateValidationError("");
    generateMutation.reset();
    handledRunIdRef.current = null;
    setActiveRunId(null);
    const parsed = generatePayrollFormSchema.safeParse({
      periodYear: Number(periodYear),
      periodMonth: Number(periodMonth),
      paydayDay: Number(paydayDay),
    });
    if (!parsed.success) {
      setGenerateValidationError(parsed.error.issues[0]?.message ?? "Check the payroll period inputs.");
      return;
    }

    try {
      const queuedRun = await generateMutation.mutateAsync(parsed.data);
      queryClient.setQueryData(payrollKeys.run(queuedRun.id), queuedRun);
      setActiveRunId(queuedRun.id);
      applyCompletedRun(queuedRun);
    } catch {
      return;
    }
  }

  function handleFilterSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const yearNum = draftFilterYear.trim() ? Number(draftFilterYear.trim()) : undefined;
    const monthNum = draftFilterMonth ? Number(draftFilterMonth) : undefined;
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
    try {
      const updated = await recalculateMutation.mutateAsync(id);
      setActionStatus(`Recalculated draft for ${updated.employeeNameSnapshot}.`);
    } catch (error) {
      setActionError(payrollErrorMessage(error));
    }
  }

  async function handleFinalize(id: string) {
    if (!session) {
      return;
    }
    setActionError("");
    setActionStatus("");
    try {
      const finalized = await finalizeMutation.mutateAsync(id);
      setActionStatus(`Finalized payroll for ${finalized.employeeNameSnapshot}.`);
    } catch (error) {
      setActionError(payrollErrorMessage(error));
    }
  }

  async function handleBulkFinalize() {
    if (!session || !appliedFilters.periodYear || !appliedFilters.periodMonth) {
      return;
    }
    setActionError("");
    setActionStatus("");
    try {
      const result = await finalizePeriodMutation.mutateAsync({
        periodYear: appliedFilters.periodYear,
        periodMonth: appliedFilters.periodMonth,
      });
      setActionStatus(
        `Finalized ${result.finalizedCount} draft(s) for ${appliedFilters.periodYear}-${String(appliedFilters.periodMonth).padStart(2, "0")}.`,
      );
    } catch (error) {
      setActionError(payrollErrorMessage(error));
    }
  }

  function handleResetFilters() {
    setDraftFilterYear("");
    setDraftFilterMonth("");
    setDraftFilterStatus("");
    setDraftSearch("");
    setAppliedFilters({ page: 1, pageSize: 25 });
  }

  async function handleSaveUnpaidLeave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) {
      return;
    }
    setLeaveError("");
    setLeaveStatus("");
    if (!selectedLeaveEmployeeId) {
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
    try {
      const saved = await recordLeaveMutation.mutateAsync({
        employeeId: selectedLeaveEmployeeId,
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
    } catch (error) {
      setLeaveError(payrollErrorMessage(error));
    }
  }

  async function handleRemoveUnpaidLeave(employeeId: string, leaveDate: string) {
    if (!session) {
      return;
    }
    setLeaveError("");
    setLeaveStatus("");
    try {
      await deleteLeaveMutation.mutateAsync({ employeeId, leaveDate });
      setLeaveStatus(`Removed unpaid leave on ${leaveDate}.`);
    } catch (error) {
      setLeaveError(payrollErrorMessage(error));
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
        {liveGenerateStatus ? (
          <div role="status" className="form-success" style={{ marginTop: "12px", marginBottom: 0 }}>
            {liveGenerateStatus}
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
                  disabled={payrollData.page <= 1 || payrollQuery.isFetching}
                  onClick={() => {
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
                  disabled={payrollData.page >= totalPages || payrollQuery.isFetching}
                  onClick={() => {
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
                  value={selectedLeaveEmployeeId}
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
