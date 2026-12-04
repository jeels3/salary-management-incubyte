import type { EmployeeStatus, EmploymentType } from "../../employees/domain/employee.types.js";
import type {
  BulkFinalizePayrollResult,
  CalculatedPayrollComponent,
  ListPayrollQuery,
  ListPayrollResult,
  ListPayrollRunsQuery,
  ListPayrollRunsResult,
  ListUnpaidLeaveEntriesQuery,
  ListUnpaidLeaveEntriesResult,
  ListUnpaidLeaveQuery,
  ListUnpaidLeaveResult,
  PayrollComponentInput,
  PayrollRecord,
  PayrollRecordSummary,
  PayrollRun,
  PayrollRunSkippedEntry,
  UnpaidLeaveEntry,
  UnpaidLeaveRecord,
} from "./payroll.types.js";

export interface EmployeePayrollScheduleContext {
  employeeId: string;
  status: EmployeeStatus;
  employmentPeriods: Array<{
    id: string;
    startDate: string;
    endDate: string | null;
  }>;
  records: PayrollRecord[];
}

export interface PayrollEligibleEmployeeContext {
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    country: string;
    department: string;
    jobTitle: string;
    employmentType: EmploymentType;
  };
  employmentPeriod: {
    id: string;
    startDate: string;
    endDate: string | null;
  } | null;
  salaryStructure: {
    id: string;
    currencyCode: string;
    currencyPrecision: number;
    components: PayrollComponentInput[];
  } | null;
  unpaidLeaveDays?: string;
}

export interface SavePayrollRecordData {
  employeeId: string;
  employmentPeriodId: string;
  salaryStructureId: string;
  fxRateId: string | null;
  periodYear: number;
  periodMonth: number;
  paydayDay: number;
  paydayDate: string;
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
  calculatedAt: Date;
  components: CalculatedPayrollComponent[];
}

export type UpsertDraftResult =
  | { action: "created" | "recalculated"; record: PayrollRecordSummary }
  | { action: "already_finalized"; record: PayrollRecordSummary };

export type BulkDraftResult =
  | { action: "created" | "recalculated"; record: PayrollRecordSummary }
  | { action: "already_finalized"; employeeId: string; employeeCode: string; employeeName: string };

export interface BulkDraftBatchOutcome {
  createdCount: number;
  recalculatedCount: number;
  alreadyFinalized: Array<{ employeeId: string; employeeCode: string; employeeName: string }>;
}

export interface FinalizedPayrollEmployee {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
}

export type FinalizePayrollResult =
  | { status: "finalized"; record: PayrollRecord }
  | { status: "already_finalized"; record: PayrollRecord }
  | { status: "not_found" };

export interface PayrollContextBatch {
  limit: number;
  afterEmployeeId?: string;
  employeeIds?: string[];
}

export interface PayrollRepository {
  findEligibleContextsForPeriod(
    periodStart: string,
    periodEnd: string,
    batch: PayrollContextBatch,
  ): Promise<PayrollEligibleEmployeeContext[]>;
  findEligibleEmployeeIdsForPeriod(
    periodStart: string,
    periodEnd: string,
    batch: PayrollContextBatch,
  ): Promise<string[]>;
  findContextByEmployeeAndPeriod(
    employeeId: string,
    periodStart: string,
    periodEnd: string,
  ): Promise<PayrollEligibleEmployeeContext | null>;
  findApplicableRatesByCurrency(
    currencyCodes: string[],
    periodEnd: string,
  ): Promise<Map<string, { id: string; ratePerUsd: string }>>;
  findAllApplicableRates?(
    periodEnd: string,
  ): Promise<Map<string, { id: string; ratePerUsd: string }>>;
  findFinalizedEmployeesForPeriod?(
    periodYear: number,
    periodMonth: number,
    employeeIds?: string[],
  ): Promise<FinalizedPayrollEmployee[]>;
  upsertDraftRecords(records: readonly SavePayrollRecordData[]): Promise<BulkDraftResult[]>;
  upsertDraftBatch?(records: readonly SavePayrollRecordData[]): Promise<BulkDraftBatchOutcome>;
  upsertDraftRecord(data: SavePayrollRecordData): Promise<UpsertDraftResult>;
  list(query: ListPayrollQuery): Promise<ListPayrollResult>;
  findById(id: string): Promise<PayrollRecord | null>;
  employeeExists(employeeId: string): Promise<boolean>;
  findRecordByEmployeeAndPeriod(
    employeeId: string,
    periodYear: number,
    periodMonth: number,
  ): Promise<PayrollRecord | null>;
  findEmployeeScheduleContext(employeeId: string): Promise<EmployeePayrollScheduleContext | null>;
  updateDraftPayday(id: string, paydayDay: number, paydayDate: string): Promise<PayrollRecord | null>;
  finalizeById(id: string, finalizedAt: Date): Promise<FinalizePayrollResult>;
  bulkFinalizeForPeriod(
    periodYear: number,
    periodMonth: number,
    finalizedAt: Date,
    employeeIds?: string[],
  ): Promise<BulkFinalizePayrollResult>;
  upsertUnpaidLeave(data: {
    employeeId: string;
    periodYear: number;
    periodMonth: number;
    unpaidDays: string;
    reason: string | null;
  }): Promise<UnpaidLeaveRecord>;
  deleteUnpaidLeave(employeeId: string, periodYear: number, periodMonth: number): Promise<boolean>;
  listUnpaidLeaves(query: ListUnpaidLeaveQuery): Promise<ListUnpaidLeaveResult>;
  upsertUnpaidLeaveEntriesAndSyncMonths(data: {
    employeeId: string;
    entries: Array<{
      leaveDate: string;
      periodYear: number;
      periodMonth: number;
      leavePortion: string;
      reason: string | null;
    }>;
  }): Promise<UnpaidLeaveEntry[]>;
  deleteUnpaidLeaveEntryAndSyncMonth(
    employeeId: string,
    leaveDate: string,
    periodYear: number,
    periodMonth: number,
  ): Promise<boolean>;
  listUnpaidLeaveEntries(query: ListUnpaidLeaveEntriesQuery): Promise<ListUnpaidLeaveEntriesResult>;
}

export interface CreatePayrollRunData {
  id: string;
  periodYear: number;
  periodMonth: number;
  paydayDay: number;
  paydayDate: string;
  requestedEmployeeIds: string[] | null;
}

export interface RecordPayrollBatchOutcomeData {
  runId: string;
  batchIndex: number;
  createdCount: number;
  recalculatedCount: number;
  skipped: PayrollRunSkippedEntry[];
  completedAt: Date;
}

export interface PayrollRunRepository {
  createRun(data: CreatePayrollRunData): Promise<PayrollRun>;
  findRunById(id: string): Promise<PayrollRun | null>;
  listRuns(query: ListPayrollRunsQuery): Promise<ListPayrollRunsResult>;
  markRunRunning(
    runId: string,
    totalEmployees: number,
    totalBatches: number,
    startedAt: Date,
    initialSkipped?: PayrollRunSkippedEntry[],
  ): Promise<PayrollRun | null>;
  markRunCompleted(runId: string, completedAt: Date): Promise<PayrollRun | null>;
  markRunFailed(runId: string, errorMessage: string, completedAt: Date): Promise<PayrollRun | null>;
  recordBatchOutcome(data: RecordPayrollBatchOutcomeData): Promise<void>;
}
