import { Link } from "react-router-dom";
import { formatMoneyDisplay, type SalarySlip, type SalarySlipLineItem } from "../schemas/payroll.schemas";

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

function formatEmploymentType(type: SalarySlip["employee"]["employmentType"]): string {
  switch (type) {
    case "FULL_TIME":
      return "Full-time";
    case "PART_TIME":
      return "Part-time";
    case "CONTRACT":
      return "Contract";
  }
}

function formatCalculationLabel(item: SalarySlipLineItem): string {
  if (item.calculationType === "FIXED") {
    return item.isProratable ? "Fixed (Prorated)" : "Fixed";
  }
  return `${item.configuredValue}% of ${item.percentageBasis === "GROSS" ? "Gross" : "Basic"}`;
}

function SlipTable({
  title,
  items,
  currencyCode,
  totalLabel,
  totalAmount,
  emptyLabel,
}: {
  title: string;
  items: SalarySlipLineItem[];
  currencyCode: string;
  totalLabel: string;
  totalAmount: string;
  emptyLabel: string;
}) {
  return (
    <div className="salary-slip-section">
      <h3>{title}</h3>
      <div className="table-scroll">
        <table className="data-table data-table-compact">
          <thead>
            <tr>
              <th>Component</th>
              <th>Calculation</th>
              <th>Base</th>
              <th>Amount ({currencyCode})</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={4} className="cell-subtext">
                  {emptyLabel}
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.componentName}</strong>
                    <div className="cell-subtext mono-cell">{item.componentCode}</div>
                  </td>
                  <td className="nowrap-cell">{formatCalculationLabel(item)}</td>
                  <td className="mono-cell">{formatMoneyDisplay(item.baseAmount)}</td>
                  <td className="mono-cell">
                    <strong>{formatMoneyDisplay(item.calculatedAmount)}</strong>
                  </td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr className="salary-slip-total-row">
              <td colSpan={3}>
                <strong>{totalLabel}</strong>
              </td>
              <td className="mono-cell">
                <strong>
                  {currencyCode} {formatMoneyDisplay(totalAmount)}
                </strong>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

export function SalarySlipView({
  slip,
  downloading,
  onDownloadPdf,
  showFullPageLink = true,
}: {
  slip: SalarySlip;
  downloading: boolean;
  onDownloadPdf: () => void;
  showFullPageLink?: boolean;
}) {
  const monthName = monthNames[slip.periodMonth - 1] ?? String(slip.periodMonth).padStart(2, "0");

  return (
    <article className="salary-slip-sheet" data-testid="salary-slip-sheet" aria-label="Salary slip">
      <header className="salary-slip-header">
        <div>
          <div className="salary-slip-brand">ACME</div>
          <p className="salary-slip-subtitle">Monthly Salary Slip</p>
        </div>
        <div className="salary-slip-header-meta">
          <div className="salary-slip-period">
            {monthName} {slip.periodYear} ({slip.periodLabel})
          </div>
          <div className="salary-slip-number mono-cell">{slip.slipNumber}</div>
        </div>
      </header>

      <div className="salary-slip-actions">
        <span className="status-pill active">Finalized · Paid</span>
        <div className="table-actions-row">
          {showFullPageLink ? (
            <Link
              to={`/payroll/${slip.payrollRecordId}/salary-slip`}
              className="secondary-button compact-button link-button"
            >
              Open full view
            </Link>
          ) : null}
          <button
            type="button"
            className="primary-button inline-button"
            disabled={downloading}
            onClick={onDownloadPdf}
          >
            {downloading ? "Preparing PDF..." : "Download PDF"}
          </button>
        </div>
      </div>

      <dl className="salary-slip-meta-grid">
        <div>
          <dt>Employee name</dt>
          <dd>{slip.employee.fullName}</dd>
        </div>
        <div>
          <dt>Employee ID</dt>
          <dd className="mono-cell">{slip.employee.employeeCode}</dd>
        </div>
        <div>
          <dt>Department &amp; role</dt>
          <dd>
            {slip.employee.department} · {slip.employee.jobTitle}
          </dd>
        </div>
        <div>
          <dt>Country &amp; type</dt>
          <dd>
            {slip.employee.country} ({formatEmploymentType(slip.employee.employmentType)})
          </dd>
        </div>
        <div>
          <dt>Payday</dt>
          <dd className="mono-cell">{slip.paydayDate}</dd>
        </div>
        <div>
          <dt>Paid days</dt>
          <dd className="mono-cell">
            {slip.attendance.paidDays} / {slip.attendance.calendarDaysInMonth} days
            {slip.attendance.unpaidLeaveDays !== "0"
              ? ` (${slip.attendance.unpaidLeaveDays} unpaid of ${slip.attendance.eligibleDays} eligible)`
              : ""}
          </dd>
        </div>
        <div>
          <dt>Currency</dt>
          <dd className="mono-cell">
            {slip.appliedFxRate
              ? `${slip.currencyCode} (1 USD = ${slip.appliedFxRate} ${slip.currencyCode})`
              : slip.currencyCode}
          </dd>
        </div>
        <div>
          <dt>Finalized date</dt>
          <dd className="mono-cell">{slip.finalizedAt.slice(0, 10)}</dd>
        </div>
      </dl>

      <div className="salary-slip-columns">
        <SlipTable
          title="Earnings"
          items={slip.earnings}
          currencyCode={slip.currencyCode}
          totalLabel="Gross earnings"
          totalAmount={slip.totals.grossAmount}
          emptyLabel="No earnings recorded."
        />
        <SlipTable
          title="Deductions"
          items={slip.deductions}
          currencyCode={slip.currencyCode}
          totalLabel="Total deductions"
          totalAmount={slip.totals.deductionsAmount}
          emptyLabel="No deductions for this month."
        />
      </div>

      <div className="salary-slip-net-banner">
        <div>
          <div className="salary-slip-net-label">Net salary payable</div>
          <div className="salary-slip-net-value">
            {slip.currencyCode} {formatMoneyDisplay(slip.totals.netAmount)}
          </div>
        </div>
        {slip.totals.netUsd ? (
          <div className="salary-slip-net-usd">
            USD Equivalent: USD {formatMoneyDisplay(slip.totals.netUsd)}
          </div>
        ) : null}
      </div>

      {slip.employerContributions.length > 0 ? (
        <SlipTable
          title="Employer contributions"
          items={slip.employerContributions}
          currencyCode={slip.currencyCode}
          totalLabel="Total employer contributions"
          totalAmount={slip.totals.employerContributionsAmount}
          emptyLabel="No employer contributions recorded."
        />
      ) : null}

      <div className="salary-slip-footer">
        <span>
          Simplified CTC: <strong>{slip.currencyCode} {formatMoneyDisplay(slip.totals.ctcAmount)}</strong>
          {slip.totals.ctcUsd ? ` (USD ${formatMoneyDisplay(slip.totals.ctcUsd)})` : ""}
        </span>
        <span>Generated {slip.generatedAt.slice(0, 10)}</span>
      </div>
    </article>
  );
}
