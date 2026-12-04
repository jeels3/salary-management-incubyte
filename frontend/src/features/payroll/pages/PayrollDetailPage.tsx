import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { Select } from "../../../shared/components/Select";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import { useAuth } from "../../auth/state/auth-context";
import { payrollErrorMessage, type PayrollApi } from "../api/payroll-api";
import {
  payrollDetailQueryOptions,
  unpaidLeaveEntriesQueryOptions,
  useDeleteUnpaidLeaveMutation,
  useDownloadSalarySlipPdfMutation,
  useFinalizePayrollMutation,
  useRecalculatePayrollMutation,
  useRecordUnpaidLeaveMutation,
  useUpdatePaydayMutation,
} from "../api/payroll-queries";
import {
  formatMoneyDisplay,
  paydayUpdateFormSchema,
  recordUnpaidLeaveDatesFormSchema,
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
  const { session } = useAuth();
  const [actionError, setActionError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [paydayDraft, setPaydayDraft] = useState<{ id: string; value: string } | null>(null);
  const [leaveStartDraft, setLeaveStartDraft] = useState<{ id: string; value: string } | null>(null);
  const [leaveEndDate, setLeaveEndDate] = useState("");
  const [leavePortion, setLeavePortion] = useState<"1" | "0.5">("1");
  const [unpaidReasonInput, setUnpaidReasonInput] = useState("");

  const paydayId = useId();
  const leaveStartId = useId();
  const leaveEndId = useId();
  const leavePortionId = useId();
  const unpaidReasonId = useId();

  const recordQuery = useQuery(payrollDetailQueryOptions(api, id, Boolean(session)));
  const record = recordQuery.data ?? null;
  const leaveEntriesQuery = useQuery(
    unpaidLeaveEntriesQueryOptions(
      api,
      {
        employeeId: record?.employeeId,
        periodYear: record?.periodYear,
        periodMonth: record?.periodMonth,
        page: 1,
        pageSize: 50,
      },
      Boolean(session && record),
    ),
  );

  const updatePaydayMutation = useUpdatePaydayMutation(api);
  const recalculateMutation = useRecalculatePayrollMutation(api);
  const finalizeMutation = useFinalizePayrollMutation(api);
  const downloadPdfMutation = useDownloadSalarySlipPdfMutation(api);
  const recordLeaveMutation = useRecordUnpaidLeaveMutation(api);
  const deleteLeaveMutation = useDeleteUnpaidLeaveMutation(api);

  const leaveEntries = leaveEntriesQuery.data?.items ?? [];
  const loading = recordQuery.isPending;
  const errorMessage =
    actionError ||
    (recordQuery.isError ? payrollErrorMessage(recordQuery.error) : "");
  const busy =
    updatePaydayMutation.isPending ||
    recalculateMutation.isPending ||
    finalizeMutation.isPending ||
    downloadPdfMutation.isPending ||
    recordLeaveMutation.isPending ||
    deleteLeaveMutation.isPending;

  const paydayInput =
    record && paydayDraft?.id === record.id
      ? paydayDraft.value
      : record
        ? String(record.paydayDay)
        : "5";
  const leaveStartDate =
    record && leaveStartDraft?.id === record.id
      ? leaveStartDraft.value
      : record
        ? `${record.periodYear}-${String(record.periodMonth).padStart(2, "0")}-01`
        : "";

  async function handleUpdatePayday(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !record || record.status === "FINALIZED") {
      return;
    }
    setActionError("");
    setStatusMessage("");
    const parsed = paydayUpdateFormSchema.safeParse({ paydayDay: Number(paydayInput) });
    if (!parsed.success) {
      setActionError(parsed.error.issues[0]?.message ?? "Payday must be between 1 and 28.");
      return;
    }
    try {
      const updated = await updatePaydayMutation.mutateAsync({
        id: record.id,
        paydayDay: parsed.data.paydayDay,
      });
      setPaydayDraft(null);
      setStatusMessage(`Updated payday to ${updated.paydayDate}.`);
    } catch (error) {
      setActionError(payrollErrorMessage(error));
    }
  }

  async function handleRecalculate() {
    if (!session || !record || record.status === "FINALIZED") {
      return;
    }
    setActionError("");
    setStatusMessage("");
    try {
      await recalculateMutation.mutateAsync(record.id);
      setStatusMessage("Draft payroll recalculated from the active salary structure.");
    } catch (error) {
      setActionError(payrollErrorMessage(error));
    }
  }

  async function handleFinalize() {
    if (!session || !record || record.status === "FINALIZED") {
      return;
    }
    setActionError("");
    setStatusMessage("");
    try {
      await finalizeMutation.mutateAsync(record.id);
      setStatusMessage("Payroll record finalized and locked.");
    } catch (error) {
      setActionError(payrollErrorMessage(error));
    }
  }

  async function handleDownloadSalarySlipPdf() {
    if (!session || !record || record.status !== "FINALIZED") {
      return;
    }
    setActionError("");
    try {
      const periodLabel = `${record.periodYear}-${String(record.periodMonth).padStart(2, "0")}`;
      await downloadPdfMutation.mutateAsync({
        mode: "byPayrollId",
        id: record.id,
        fallbackFilename: `salary-slip-${record.employeeCodeSnapshot}-${periodLabel}.pdf`,
      });
    } catch (error) {
      setActionError(payrollErrorMessage(error));
    }
  }

  async function handleAddLeaveDates(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !record || record.status === "FINALIZED") {
      return;
    }
    setActionError("");
    setStatusMessage("");
    const parsed = recordUnpaidLeaveDatesFormSchema.safeParse({
      startDate: leaveStartDate,
      endDate: leaveEndDate || undefined,
      leavePortion,
      reason: unpaidReasonInput,
    });
    if (!parsed.success) {
      setActionError(parsed.error.issues[0]?.message ?? "Enter valid leave dates.");
      return;
    }
    try {
      await recordLeaveMutation.mutateAsync({
        employeeId: record.employeeId,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate || undefined,
        leavePortion: parsed.data.leavePortion,
        reason: parsed.data.reason || null,
      });
      const refreshedResult = await recordQuery.refetch();
      const refreshed = refreshedResult.data ?? record;
      setUnpaidReasonInput("");
      setLeaveEndDate("");
      setStatusMessage(
        `Saved unpaid leave (${refreshed.unpaidLeaveDays} day(s) total, ${refreshed.paidDays} paid days) and recalculated draft.`,
      );
    } catch (error) {
      setActionError(payrollErrorMessage(error));
    }
  }

  async function handleRemoveLeaveDate(leaveDate: string) {
    if (!session || !record || record.status === "FINALIZED") {
      return;
    }
    setActionError("");
    setStatusMessage("");
    try {
      await deleteLeaveMutation.mutateAsync({
        employeeId: record.employeeId,
        leaveDate,
      });
      const refreshedResult = await recordQuery.refetch();
      const refreshed = refreshedResult.data ?? record;
      setStatusMessage(
        `Removed leave date ${leaveDate} (${refreshed.unpaidLeaveDays} unpaid day(s), ${refreshed.paidDays} paid days).`,
      );
    } catch (error) {
      setActionError(payrollErrorMessage(error));
    }
  }

  return (
    <WorkspaceLayout>
      <div className="back-row">
        <Link to="/payroll" className="back-link">
          ← Back to payroll
        </Link>
      </div>
      <div className="page-header-row compact-page-header">
        <div>
          <h1>
            {record
              ? `${record.employeeNameSnapshot} (${record.employeeCodeSnapshot})`
              : "Payroll record"}
          </h1>
          {record ? (
            <p className="workspace-description">
              {record.periodYear}-{String(record.periodMonth).padStart(2, "0")} • {record.countrySnapshot} •{" "}
              {record.departmentSnapshot} • Paid {record.paidDays} / {record.calendarDaysInMonth} days
              {record.unpaidLeaveDays !== "0"
                ? ` (${record.unpaidLeaveDays} unpaid of ${record.eligibleDays} eligible)`
                : ""}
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
              <>
                <form onSubmit={handleUpdatePayday} className="draft-toolbar" noValidate>
                  <div className="field">
                    <label htmlFor={paydayId}>Payday (1-28)</label>
                    <input
                      id={paydayId}
                      type="text"
                      inputMode="numeric"
                      value={paydayInput}
                      onChange={(event) =>
                        setPaydayDraft({ id: record.id, value: event.target.value })
                      }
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

                <form onSubmit={handleAddLeaveDates} className="draft-toolbar" noValidate>
                  <div className="field">
                    <label htmlFor={leaveStartId}>Leave date</label>
                    <input
                      id={leaveStartId}
                      type="date"
                      value={leaveStartDate}
                      onChange={(event) =>
                        setLeaveStartDraft({ id: record.id, value: event.target.value })
                      }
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
                      onChange={(next) => setLeavePortion(next as "1" | "0.5")}
                      options={[
                        { value: "1", label: "Full day (1)" },
                        { value: "0.5", label: "Half day (0.5)" },
                      ]}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor={unpaidReasonId}>Reason (optional)</label>
                    <input
                      id={unpaidReasonId}
                      type="text"
                      maxLength={255}
                      placeholder="Optional note"
                      value={unpaidReasonInput}
                      onChange={(event) => setUnpaidReasonInput(event.target.value)}
                    />
                  </div>
                  <button type="submit" className="secondary-button inline-button" disabled={busy}>
                    Add leave date
                  </button>
                </form>
              </>
            ) : (
              <div className="draft-toolbar" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <p className="directory-summary" style={{ marginBottom: 0 }}>
                  Finalized at {record.finalizedAt?.slice(0, 10) ?? ""}. Finalized payroll records are immutable.
                </p>
                <div className="table-actions-row">
                  <Link
                    to={`/payroll/${record.id}/salary-slip`}
                    className="secondary-button inline-button link-button"
                  >
                    View salary slip
                  </Link>
                  <button
                    type="button"
                    className="primary-button inline-button"
                    disabled={busy}
                    onClick={() => void handleDownloadSalarySlipPdf()}
                  >
                    {busy ? "Preparing PDF..." : "Download PDF"}
                  </button>
                </div>
              </div>
            )}
          </section>

          {leaveEntries.length > 0 ? (
            <section className="panel-card" aria-label="Unpaid leave dates">
              <h2>Unpaid leave dates ({record.unpaidLeaveDays} day(s))</h2>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Leave date</th>
                      <th>Duration</th>
                      <th>Reason</th>
                      {record.status === "DRAFT" ? <th>Actions</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {leaveEntries.map((entry) => (
                      <tr key={entry.id}>
                        <td className="mono-cell">{entry.leaveDate}</td>
                        <td className="mono-cell">
                          {entry.leavePortion === "0.5" ? "Half day (0.5)" : "Full day (1)"}
                        </td>
                        <td>{entry.reason ?? "—"}</td>
                        {record.status === "DRAFT" ? (
                          <td className="nowrap-cell">
                            <button
                              type="button"
                              className="secondary-button compact-button"
                              disabled={busy}
                              onClick={() => void handleRemoveLeaveDate(entry.leaveDate)}
                            >
                              Remove
                            </button>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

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
