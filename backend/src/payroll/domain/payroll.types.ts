import type { EmploymentType } from "../../employees/domain/employee.types.js";
import type {
  CalculationType,
  ComponentCategory,
  PercentageBasis,
} from "../../salary-components/domain/salary-component.types.js";

export type PayrollStatus = "DRAFT" | "FINALIZED";

export type PayrollRunStatus = "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED";

export type PayrollSkipReason =
  | "ALREADY_FINALIZED"
  | "NO_ELIGIBLE_DAYS"
  | "NO_ACTIVE_SALARY_STRUCTURE"
  | "DEDUCTIONS_EXCEED_GROSS"
  | "INVALID_UNPAID_LEAVE_DAYS";

export interface PayrollRunSkippedEntry {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  reason: PayrollSkipReason;
  detail: string;
}

export interface PayrollRun {
  id: string;
  periodYear: number;
  periodMonth: number;
  paydayDay: number;
  paydayDate: string;
  status: PayrollRunStatus;
  requestedEmployeeIds: string[] | null;
  totalEmployees: number;
  totalBatches: number;
  completedBatches: number;
  createdCount: number;
  recalculatedCount: number;
  skippedCount: number;
  skipped: PayrollRunSkippedEntry[];
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListPayrollRunsQuery {
  periodYear?: number;
  periodMonth?: number;
  status?: PayrollRunStatus;
  page?: number;
  pageSize?: number;
}

export interface ListPayrollRunsResult {
  items: PayrollRun[];
  total: number;
  page: number;
  pageSize: number;
}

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
  unpaidLeaveDays?: string;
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
  unpaidLeaveDays: string;
  paidDays: string;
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
  unpaidLeaveDays: string;
  paidDays: string;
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
  reason:
    | "ALREADY_FINALIZED"
    | "NO_ELIGIBLE_DAYS"
    | "NO_ACTIVE_SALARY_STRUCTURE"
    | "DEDUCTIONS_EXCEED_GROSS"
    | "INVALID_UNPAID_LEAVE_DAYS";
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
  | "DEDUCTIONS_EXCEED_GROSS"
  | "INVALID_UNPAID_LEAVE_DAYS";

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
  unpaidLeaveDays: string | null;
  paidDays: string | null;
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

export interface UnpaidLeaveRecord {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  periodYear: number;
  periodMonth: number;
  unpaidDays: string;
  reason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UnpaidLeaveEntry {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  leaveDate: string;
  periodYear: number;
  periodMonth: number;
  leavePortion: string;
  reason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecordUnpaidLeaveDatesInput {
  employeeId: string;
  startDate: string;
  endDate?: string;
  leavePortion?: string | number;
  reason?: string | null;
}

export interface ListUnpaidLeaveEntriesQuery {
  periodYear?: number;
  periodMonth?: number;
  employeeId?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface ListUnpaidLeaveEntriesResult {
  items: UnpaidLeaveEntry[];
  total: number;
  page: number;
  pageSize: number;
}

export interface UpsertUnpaidLeaveInput {
  employeeId: string;
  periodYear: number;
  periodMonth: number;
  unpaidDays: string | number;
  reason?: string | null;
}

export interface ListUnpaidLeaveQuery {
  periodYear?: number;
  periodMonth?: number;
  employeeId?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface ListUnpaidLeaveResult {
  items: UnpaidLeaveRecord[];
  total: number;
  page: number;
  pageSize: number;
}

export type PayrollErrorCode =
  | "INVALID_PAYROLL_PERIOD"
  | "INVALID_PAYDAY"
  | "PAYROLL_NOT_FOUND"
  | "PAYROLL_RUN_NOT_FOUND"
  | "PAYROLL_RUN_IN_PROGRESS"
  | "PAYROLL_QUEUE_UNAVAILABLE"
  | "PAYROLL_NOT_FINALIZED"
  | "SALARY_SLIP_NOT_FOUND"
  | "UNPAID_LEAVE_NOT_FOUND"
  | "EMPLOYEE_NOT_FOUND"
  | "EMPLOYEE_NOT_ELIGIBLE"
  | "NO_ACTIVE_SALARY_STRUCTURE"
  | "PAYROLL_ALREADY_FINALIZED"
  | "INVALID_CALCULATION"
  | "INVALID_UNPAID_LEAVE_DAYS"
  | "DEDUCTIONS_EXCEED_GROSS";

export interface SalarySlipLineItem {
  id: string;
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

export interface SalarySlip {
  payrollRecordId: string;
  slipNumber: string;
  periodYear: number;
  periodMonth: number;
  periodLabel: string;
  paydayDate: string;
  finalizedAt: string;
  generatedAt: string;
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    country: string;
    department: string;
    jobTitle: string;
    employmentType: EmploymentType;
  };
  attendance: {
    calendarDaysInMonth: number;
    eligibleDays: number;
    unpaidLeaveDays: string;
    paidDays: string;
  };
  currencyCode: string;
  appliedFxRate: string | null;
  earnings: SalarySlipLineItem[];
  deductions: SalarySlipLineItem[];
  employerContributions: SalarySlipLineItem[];
  totals: {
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
  };
}

export interface SalarySlipPdfDocument {
  filename: string;
  content: Buffer;
}
