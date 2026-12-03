import type { EmploymentType } from "../../employees/domain/employee.types.js";
import type {
  CalculationType,
  ComponentCategory,
  PercentageBasis,
} from "../../salary-components/domain/salary-component.types.js";

export type PayrollStatus = "DRAFT" | "FINALIZED";

export interface PayrollComponentInput {
  code: string;
  name: string;
  category: ComponentCategory;
  calculationType: CalculationType;
  percentageBasis: PercentageBasis | null;
  isProratable: boolean;
  value: string;
  sortOrder: number;
}

export interface PayrollCalculationInput {
  periodYear: number;
  periodMonth: number;
  currencyCode: string;
  currencyPrecision: number;
  eligibleDays: number;
  calendarDaysInMonth: number;
  components: PayrollComponentInput[];
  applicableFxRate: {
    id: string | null;
    ratePerUsd: string;
  } | null;
}

export interface CalculatedPayrollComponent {
  componentCode: string;
  componentName: string;
  category: ComponentCategory;
  calculationType: CalculationType;
  percentageBasis: PercentageBasis | null;
  isProratable: boolean;
  configuredValue: string;
  baseAmount: string;
  calculatedAmount: string;
  calculatedAmountUsd: string | null;
  sortOrder: number;
}

export interface PayrollCalculationResult {
  eligibleDays: number;
  calendarDaysInMonth: number;
  currencyCode: string;
  fxRateId: string | null;
  appliedFxRate: string | null;
  grossAmount: string;
  deductionsAmount: string;
  netAmount: string;
  employerContributionsAmount: string;
  ctcAmount: string;
  grossUsd: string | null;
  deductionsUsd: string | null;
  netUsd: string | null;
  employerContributionsUsd: string | null;
  ctcUsd: string | null;
  components: CalculatedPayrollComponent[];
}

export interface PayrollRecordComponent extends CalculatedPayrollComponent {
  id: string;
}

export interface PayrollRecordSummary {
  id: string;
  employeeId: string;
  employmentPeriodId: string;
  salaryStructureId: string;
  fxRateId: string | null;
  periodYear: number;
  periodMonth: number;
  paydayDay: number;
  paydayDate: string;
  status: PayrollStatus;
  employeeCodeSnapshot: string;
  employeeNameSnapshot: string;
  countrySnapshot: string;
  departmentSnapshot: string;
  jobTitleSnapshot: string;
  employmentTypeSnapshot: EmploymentType;
  eligibleDays: number;
  calendarDaysInMonth: number;
  currencyCode: string;
  appliedFxRate: string | null;
  grossAmount: string;
  deductionsAmount: string;
  netAmount: string;
  employerContributionsAmount: string;
  ctcAmount: string;
  grossUsd: string | null;
  deductionsUsd: string | null;
  netUsd: string | null;
  employerContributionsUsd: string | null;
  ctcUsd: string | null;
  calculatedAt: string;
  finalizedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PayrollRecord extends PayrollRecordSummary {
  components: PayrollRecordComponent[];
}

export interface GeneratePayrollInput {
  periodYear: number;
  periodMonth: number;
  paydayDay: number;
  employeeIds?: string[];
}

export interface SkippedPayrollEmployee {
  employeeId: string;
  employeeCode: string;
  reason: "ALREADY_FINALIZED" | "NO_ELIGIBLE_DAYS" | "NO_ACTIVE_SALARY_STRUCTURE" | "DEDUCTIONS_EXCEED_GROSS";
}

export interface GeneratePayrollResult {
  periodYear: number;
  periodMonth: number;
  paydayDay: number;
  paydayDate: string;
  createdCount: number;
  recalculatedCount: number;
  skippedCount: number;
  records: PayrollRecordSummary[];
  skipped: SkippedPayrollEmployee[];
}

export interface BulkFinalizePayrollInput {
  periodYear: number;
  periodMonth: number;
  employeeIds?: string[];
}

export interface BulkFinalizePayrollResult {
  periodYear: number;
  periodMonth: number;
  finalizedCount: number;
  alreadyFinalizedCount: number;
  records: PayrollRecordSummary[];
}

export interface ListPayrollQuery {
  periodYear?: number;
  periodMonth?: number;
  status?: PayrollStatus;
  employeeId?: string;
  country?: string;
  department?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface ListPayrollResult {
  items: PayrollRecordSummary[];
  total: number;
  draftCount: number;
  finalizedCount: number;
  page: number;
  pageSize: number;
}

export type NextSalaryAvailability = "SCHEDULED" | "PROJECTED" | "UNAVAILABLE";
export type NextSalaryUnavailableReason =
  | "INACTIVE_EMPLOYEE"
  | "NO_ACTIVE_SALARY_STRUCTURE"
  | "NOT_ELIGIBLE"
  | "DEDUCTIONS_EXCEED_GROSS";

export interface EmployeeNextSalary {
  availability: NextSalaryAvailability;
  source: "PAYROLL_RECORD" | "PROJECTED" | null;
  payrollRecordId: string | null;
  payrollStatus: PayrollStatus | null;
  periodYear: number | null;
  periodMonth: number | null;
  paydayDate: string | null;
  paydayWindowStart: string | null;
  paydayWindowEnd: string | null;
  eligibleDays: number | null;
  calendarDaysInMonth: number | null;
  currencyCode: string | null;
  appliedFxRate: string | null;
  grossAmount: string | null;
  deductionsAmount: string | null;
  netAmount: string | null;
  employerContributionsAmount: string | null;
  ctcAmount: string | null;
  grossUsd: string | null;
  deductionsUsd: string | null;
  netUsd: string | null;
  employerContributionsUsd: string | null;
  ctcUsd: string | null;
  components: CalculatedPayrollComponent[];
  reason: NextSalaryUnavailableReason | null;
}

export type PayrollErrorCode =
  | "INVALID_PAYROLL_PERIOD"
  | "INVALID_PAYDAY"
  | "PAYROLL_NOT_FOUND"
  | "EMPLOYEE_NOT_FOUND"
  | "EMPLOYEE_NOT_ELIGIBLE"
  | "NO_ACTIVE_SALARY_STRUCTURE"
  | "PAYROLL_ALREADY_FINALIZED"
  | "INVALID_CALCULATION"
  | "DEDUCTIONS_EXCEED_GROSS";
