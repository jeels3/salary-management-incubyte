import { PayrollError } from "./payroll.errors.js";
import type { PayrollRecord, SalarySlip, SalarySlipLineItem } from "./payroll.types.js";

function toLineItem(component: PayrollRecord["components"][number]): SalarySlipLineItem {
  return {
    id: component.id,
    componentCode: component.componentCode,
    componentName: component.componentName,
    category: component.category,
    calculationType: component.calculationType,
    percentageBasis: component.percentageBasis,
    isProratable: component.isProratable,
    configuredValue: component.configuredValue,
    baseAmount: component.baseAmount,
    calculatedAmount: component.calculatedAmount,
    calculatedAmountUsd: component.calculatedAmountUsd,
    sortOrder: component.sortOrder,
  };
}

function formatPeriodLabel(periodYear: number, periodMonth: number): string {
  return `${String(periodYear).padStart(4, "0")}-${String(periodMonth).padStart(2, "0")}`;
}

function buildSlipNumber(record: PayrollRecord): string {
  const periodLabel = formatPeriodLabel(record.periodYear, record.periodMonth).replace("-", "");
  const cleanCode = record.employeeCodeSnapshot.replace(/[^A-Za-z0-9_-]/g, "").toUpperCase();
  const suffix = record.id.slice(0, 8).toUpperCase();
  return `SLIP-${periodLabel}-${cleanCode}-${suffix}`;
}

export interface SalarySlipPdfRenderer {
  render(slip: SalarySlip): Promise<Buffer>;
}

export function buildSalarySlipFilename(slip: Pick<SalarySlip, "employee" | "periodLabel">): string {
  const safeCode = slip.employee.employeeCode.replace(/[^A-Za-z0-9_-]/g, "_");
  return `salary-slip-${safeCode}-${slip.periodLabel}.pdf`;
}

export function buildSalarySlip(record: PayrollRecord, generatedAt: Date): SalarySlip {
  if (record.status !== "FINALIZED" || !record.finalizedAt) {
    throw new PayrollError(
      "PAYROLL_NOT_FINALIZED",
      "Salary slip is available only after the employee's payroll for this month is finalized",
    );
  }

  const ordered = record.components.slice().sort((left, right) => left.sortOrder - right.sortOrder);
  const earnings: SalarySlipLineItem[] = [];
  const deductions: SalarySlipLineItem[] = [];
  const employerContributions: SalarySlipLineItem[] = [];

  for (const component of ordered) {
    const item = toLineItem(component);
    if (component.category === "EARNING") {
      earnings.push(item);
    } else if (component.category === "DEDUCTION") {
      deductions.push(item);
    } else {
      employerContributions.push(item);
    }
  }

  return {
    payrollRecordId: record.id,
    slipNumber: buildSlipNumber(record),
    periodYear: record.periodYear,
    periodMonth: record.periodMonth,
    periodLabel: formatPeriodLabel(record.periodYear, record.periodMonth),
    paydayDate: record.paydayDate,
    finalizedAt: record.finalizedAt,
    generatedAt: generatedAt.toISOString(),
    employee: {
      id: record.employeeId,
      employeeCode: record.employeeCodeSnapshot,
      fullName: record.employeeNameSnapshot,
      country: record.countrySnapshot,
      department: record.departmentSnapshot,
      jobTitle: record.jobTitleSnapshot,
      employmentType: record.employmentTypeSnapshot,
    },
    attendance: {
      calendarDaysInMonth: record.calendarDaysInMonth,
      eligibleDays: record.eligibleDays,
      unpaidLeaveDays: record.unpaidLeaveDays,
      paidDays: record.paidDays,
    },
    currencyCode: record.currencyCode,
    appliedFxRate: record.appliedFxRate,
    earnings,
    deductions,
    employerContributions,
    totals: {
      grossAmount: record.grossAmount,
      deductionsAmount: record.deductionsAmount,
      netAmount: record.netAmount,
      employerContributionsAmount: record.employerContributionsAmount,
      ctcAmount: record.ctcAmount,
      grossUsd: record.grossUsd,
      deductionsUsd: record.deductionsUsd,
      netUsd: record.netUsd,
      employerContributionsUsd: record.employerContributionsUsd,
      ctcUsd: record.ctcUsd,
    },
  };
}
