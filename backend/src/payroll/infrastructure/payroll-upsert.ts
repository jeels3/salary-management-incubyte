import { randomUUID } from "node:crypto";
import { Prisma } from "../../generated/prisma/client.js";
import type { SavePayrollRecordData } from "../domain/payroll.repository.js";

const payrollColumns = {
  employeeId: "employee_id",
  employmentPeriodId: "employment_period_id",
  salaryStructureId: "salary_structure_id",
  fxRateId: "fx_rate_id",
  periodYear: "period_year",
  periodMonth: "period_month",
  paydayDay: "payday_day",
  paydayDate: "payday_date",
  employeeCodeSnapshot: "employee_code_snapshot",
  employeeNameSnapshot: "employee_name_snapshot",
  countrySnapshot: "country_snapshot",
  departmentSnapshot: "department_snapshot",
  jobTitleSnapshot: "job_title_snapshot",
  employmentTypeSnapshot: "employment_type_snapshot",
  eligibleDays: "eligible_days",
  unpaidLeaveDays: "unpaid_leave_days",
  paidDays: "paid_days",
  calendarDaysInMonth: "calendar_days_in_month",
  currencyCode: "currency_code",
  appliedFxRate: "applied_fx_rate",
  grossAmount: "gross_amount",
  deductionsAmount: "deductions_amount",
  netAmount: "net_amount",
  employerContributionsAmount: "employer_contributions_amount",
  ctcAmount: "ctc_amount",
  grossUsd: "gross_usd",
  deductionsUsd: "deductions_usd",
  netUsd: "net_usd",
  employerContributionsUsd: "employer_contributions_usd",
  ctcUsd: "ctc_usd",
  calculatedAt: "calculated_at",
} satisfies Record<Exclude<keyof SavePayrollRecordData, "components">, string>;

const recordKeyColumns = new Set(["employee_id", "period_year", "period_month"]);
const columns = Object.values(payrollColumns);
const insertColumns = Prisma.join(columns.map((column) => Prisma.raw(column)));
const updateColumns = Prisma.join(columns
  .filter((column) => !recordKeyColumns.has(column))
  .map((column) => Prisma.raw(`${column} = EXCLUDED.${column}`)));

export function buildPayrollUpsert(records: readonly SavePayrollRecordData[]) {
  const proposedIds = new Set<string>();
  const rows = records.map((record) => {
    const id = randomUUID();
    proposedIds.add(id);
    return {
      id,
      ...Object.fromEntries(Object.entries(payrollColumns).map(([field, column]) => [
        column, record[field as keyof typeof payrollColumns],
      ])),
    };
  });
  const statement = Prisma.sql`
    INSERT INTO payroll_records (id, ${insertColumns}, updated_at)
    SELECT id, ${insertColumns}, statement_timestamp()
    FROM jsonb_populate_recordset(NULL::payroll_records, ${JSON.stringify(rows)}::jsonb)
    ORDER BY employee_id, period_year, period_month
    ON CONFLICT (employee_id, period_year, period_month) DO UPDATE
    SET ${updateColumns}, updated_at = EXCLUDED.updated_at
    WHERE payroll_records.status = 'DRAFT'
    RETURNING id, employee_id AS "employeeId", period_year AS "periodYear", period_month AS "periodMonth"
  `;
  return { statement, proposedIds };
}
