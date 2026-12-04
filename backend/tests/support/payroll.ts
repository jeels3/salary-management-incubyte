import { randomUUID } from "node:crypto";
import type { PayrollService } from "../../src/payroll/application/payroll.service.js";
import type {
  BulkDraftBatchOutcome,
  CreatePayrollRunData,
  EmployeePayrollScheduleContext,
  FinalizedPayrollEmployee,
  FinalizePayrollResult,
  PayrollContextBatch,
  PayrollEligibleEmployeeContext,
  PayrollRepository,
  PayrollRunRepository,
  RecordPayrollBatchOutcomeData,
  SavePayrollRecordData,
  UpsertDraftResult,
} from "../../src/payroll/domain/payroll.repository.js";
import type {
  PayrollBatchJobPayload,
  PayrollQueue,
  PayrollRunJobPayload,
} from "../../src/payroll/domain/payroll-queue.js";
import {
  formatHalfDayUnits,
  parseUnpaidLeaveHalfDayUnits,
} from "../../src/payroll/domain/payroll-calendar.js";
import type {
  BulkFinalizePayrollResult,
  ListPayrollQuery,
  ListPayrollResult,
  ListPayrollRunsQuery,
  ListPayrollRunsResult,
  ListUnpaidLeaveEntriesQuery,
  ListUnpaidLeaveEntriesResult,
  ListUnpaidLeaveQuery,
  ListUnpaidLeaveResult,
  PayrollRecord,
  PayrollRecordSummary,
  PayrollRun,
  PayrollRunSkippedEntry,
  UnpaidLeaveEntry,
  UnpaidLeaveRecord,
} from "../../src/payroll/domain/payroll.types.js";

export class InMemoryPayrollRepository implements PayrollRepository {
  readonly contexts: PayrollEligibleEmployeeContext[] = [];
  readonly rates = new Map<string, Array<{ id: string; effectiveDate: string; ratePerUsd: string }>>();
  readonly records: PayrollRecord[] = [];
  readonly unpaidLeaves: UnpaidLeaveRecord[] = [];
  readonly unpaidLeaveEntries: UnpaidLeaveEntry[] = [];

  async findEligibleContextsForPeriod(
    periodStart: string,
    _periodEnd: string,
    batch: PayrollContextBatch,
  ): Promise<PayrollEligibleEmployeeContext[]> {
    const periodYear = Number(periodStart.slice(0, 4));
    const periodMonth = Number(periodStart.slice(5, 7));
    return this.contexts
      .filter((context) => !batch.employeeIds || batch.employeeIds.includes(context.employee.id))
      .filter((context) => !batch.afterEmployeeId || context.employee.id > batch.afterEmployeeId)
      .slice()
      .sort((left, right) => left.employee.id.localeCompare(right.employee.id))
      .slice(0, batch.limit)
      .map((context) => {
        const leave = this.unpaidLeaves.find(
          (item) =>
            item.employeeId === context.employee.id &&
            item.periodYear === periodYear &&
            item.periodMonth === periodMonth,
        );
        return {
          ...context,
          unpaidLeaveDays: leave?.unpaidDays ?? context.unpaidLeaveDays ?? "0",
        };
      });
  }

  async findEligibleEmployeeIdsForPeriod(
    _periodStart: string,
    _periodEnd: string,
    batch: PayrollContextBatch,
  ): Promise<string[]> {
    return this.contexts
      .filter((context) => !batch.employeeIds || batch.employeeIds.includes(context.employee.id))
      .filter((context) => !batch.afterEmployeeId || context.employee.id > batch.afterEmployeeId)
      .slice()
      .sort((left, right) => left.employee.id.localeCompare(right.employee.id))
      .slice(0, batch.limit)
      .map((context) => context.employee.id);
  }

  async findContextByEmployeeAndPeriod(
    employeeId: string,
    periodStart: string,
    periodEnd: string,
  ): Promise<PayrollEligibleEmployeeContext | null> {
    const contexts = await this.findEligibleContextsForPeriod(periodStart, periodEnd, {
      employeeIds: [employeeId],
      limit: 1,
    });
    return contexts[0] ?? null;
  }

  async findApplicableRatesByCurrency(
    currencyCodes: string[],
    periodEnd: string,
  ): Promise<Map<string, { id: string; ratePerUsd: string }>> {
    const result = new Map<string, { id: string; ratePerUsd: string }>();
    for (const code of currencyCodes) {
      const normalized = code.trim().toUpperCase();
      if (normalized === "USD") {
        continue;
      }
      const candidates = (this.rates.get(normalized) ?? [])
        .filter((rate) => rate.effectiveDate <= periodEnd)
        .sort((left, right) => right.effectiveDate.localeCompare(left.effectiveDate));
      if (candidates[0]) {
        result.set(normalized, { id: candidates[0].id, ratePerUsd: candidates[0].ratePerUsd });
      }
    }
    return result;
  }

  async findAllApplicableRates(
    periodEnd: string,
  ): Promise<Map<string, { id: string; ratePerUsd: string }>> {
    return this.findApplicableRatesByCurrency(Array.from(this.rates.keys()), periodEnd);
  }

  async findFinalizedEmployeesForPeriod(
    periodYear: number,
    periodMonth: number,
    employeeIds?: string[],
  ): Promise<FinalizedPayrollEmployee[]> {
    const idSet = employeeIds ? new Set(employeeIds) : null;
    return this.records
      .filter(
        (record) =>
          record.periodYear === periodYear &&
          record.periodMonth === periodMonth &&
          record.status === "FINALIZED" &&
          (!idSet || idSet.has(record.employeeId)),
      )
      .map((record) => ({
        employeeId: record.employeeId,
        employeeCode: record.employeeCodeSnapshot,
        employeeName: record.employeeNameSnapshot,
      }));
  }

  async upsertDraftRecords(records: readonly SavePayrollRecordData[]) {
    return Promise.all(records.map(async (record) => {
      const result = await this.upsertDraftRecord(record);
      return result.action === "already_finalized"
        ? {
            action: result.action,
            employeeId: record.employeeId,
            employeeCode: record.employeeCodeSnapshot,
            employeeName: record.employeeNameSnapshot,
          }
        : result;
    }));
  }

  async upsertDraftBatch(records: readonly SavePayrollRecordData[]): Promise<BulkDraftBatchOutcome> {
    const outcomes = await this.upsertDraftRecords(records);
    let createdCount = 0;
    let recalculatedCount = 0;
    const alreadyFinalized: BulkDraftBatchOutcome["alreadyFinalized"] = [];
    for (const outcome of outcomes) {
      if (outcome.action === "already_finalized") {
        alreadyFinalized.push({
          employeeId: outcome.employeeId,
          employeeCode: outcome.employeeCode,
          employeeName: outcome.employeeName,
        });
      } else if (outcome.action === "created") {
        createdCount += 1;
      } else {
        recalculatedCount += 1;
      }
    }
    return { createdCount, recalculatedCount, alreadyFinalized };
  }

  async upsertDraftRecord(data: SavePayrollRecordData): Promise<UpsertDraftResult> {
    const existing = this.records.find(
      (record) =>
        record.employeeId === data.employeeId &&
        record.periodYear === data.periodYear &&
        record.periodMonth === data.periodMonth,
    );
    const nowIso = data.calculatedAt.toISOString();
    if (existing) {
      if (existing.status === "FINALIZED") {
        return { action: "already_finalized", record: this.toSummary(existing) };
      }
      Object.assign(existing, {
        ...data,
        calculatedAt: nowIso,
        updatedAt: nowIso,
        components: data.components.map((component) => ({ id: randomUUID(), ...component })),
      });
      return { action: "recalculated", record: this.toSummary(existing) };
    }

    const created: PayrollRecord = {
      id: randomUUID(),
      ...data,
      status: "DRAFT",
      calculatedAt: nowIso,
      finalizedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      components: data.components.map((component) => ({ id: randomUUID(), ...component })),
    };
    this.records.push(created);
    return { action: "created", record: this.toSummary(created) };
  }

  async list(query: ListPayrollQuery): Promise<ListPayrollResult> {
    let filtered = this.records.slice();
    if (query.periodYear !== undefined) {
      filtered = filtered.filter((r) => r.periodYear === query.periodYear);
    }
    if (query.periodMonth !== undefined) {
      filtered = filtered.filter((r) => r.periodMonth === query.periodMonth);
    }
    if (query.status !== undefined) {
      filtered = filtered.filter((r) => r.status === query.status);
    }
    if (query.employeeId !== undefined) {
      filtered = filtered.filter((r) => r.employeeId === query.employeeId);
    }
    if (query.country) {
      filtered = filtered.filter((r) => r.countrySnapshot === query.country);
    }
    if (query.department) {
      filtered = filtered.filter((r) => r.departmentSnapshot === query.department);
    }
    if (query.search) {
      const q = query.search.toLowerCase();
      filtered = filtered.filter(
        (r) =>
          r.employeeNameSnapshot.toLowerCase().includes(q) ||
          r.employeeCodeSnapshot.toLowerCase().includes(q),
      );
    }
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const start = (page - 1) * pageSize;
    const draftCount = filtered.filter((r) => r.status === "DRAFT").length;
    const finalizedCount = filtered.filter((r) => r.status === "FINALIZED").length;
    return {
      items: filtered.slice(start, start + pageSize).map((r) => this.toSummary(r)),
      total: filtered.length,
      draftCount,
      finalizedCount,
      page,
      pageSize,
    };
  }

  async findById(id: string): Promise<PayrollRecord | null> {
    return this.records.find((r) => r.id === id) ?? null;
  }

  async employeeExists(employeeId: string): Promise<boolean> {
    return (
      this.contexts.some((c) => c.employee.id === employeeId) ||
      this.records.some((r) => r.employeeId === employeeId)
    );
  }

  async findRecordByEmployeeAndPeriod(
    employeeId: string,
    periodYear: number,
    periodMonth: number,
  ): Promise<PayrollRecord | null> {
    return (
      this.records.find(
        (r) => r.employeeId === employeeId && r.periodYear === periodYear && r.periodMonth === periodMonth,
      ) ?? null
    );
  }

  async findEmployeeScheduleContext(employeeId: string): Promise<EmployeePayrollScheduleContext | null> {
    const context = this.contexts.find((item) => item.employee.id === employeeId);
    if (!context) {
      return null;
    }
    return {
      employeeId,
      status: context.employmentPeriod && context.employmentPeriod.endDate === null ? "ACTIVE" : "INACTIVE",
      employmentPeriods: context.employmentPeriod ? [context.employmentPeriod] : [],
      records: this.records.filter((record) => record.employeeId === employeeId),
    };
  }

  async updateDraftPayday(id: string, paydayDay: number, paydayDate: string): Promise<PayrollRecord | null> {
    const existing = this.records.find((r) => r.id === id);
    if (!existing) {
      return null;
    }
    if (existing.status === "DRAFT") {
      existing.paydayDay = paydayDay;
      existing.paydayDate = paydayDate;
    }
    return existing;
  }

  async finalizeById(id: string, finalizedAt: Date): Promise<FinalizePayrollResult> {
    const existing = this.records.find((r) => r.id === id);
    if (!existing) {
      return { status: "not_found" };
    }
    if (existing.status === "FINALIZED") {
      return { status: "already_finalized", record: existing };
    }
    existing.status = "FINALIZED";
    existing.finalizedAt = finalizedAt.toISOString();
    existing.updatedAt = finalizedAt.toISOString();
    return { status: "finalized", record: existing };
  }

  async bulkFinalizeForPeriod(
    periodYear: number,
    periodMonth: number,
    finalizedAt: Date,
    employeeIds?: string[],
  ): Promise<BulkFinalizePayrollResult> {
    const idSet = employeeIds ? new Set(employeeIds) : null;
    const matching = this.records.filter(
      (r) => r.periodYear === periodYear && r.periodMonth === periodMonth && (!idSet || idSet.has(r.employeeId)),
    );
    let finalizedCount = 0;
    let alreadyFinalizedCount = 0;
    for (const record of matching) {
      if (record.status === "FINALIZED") {
        alreadyFinalizedCount += 1;
      } else {
        record.status = "FINALIZED";
        record.finalizedAt = finalizedAt.toISOString();
        record.updatedAt = finalizedAt.toISOString();
        finalizedCount += 1;
      }
    }
    return {
      periodYear,
      periodMonth,
      finalizedCount,
      alreadyFinalizedCount,
      records: matching.map((r) => this.toSummary(r)),
    };
  }

  async upsertUnpaidLeave(data: {
    employeeId: string;
    periodYear: number;
    periodMonth: number;
    unpaidDays: string;
    reason: string | null;
  }): Promise<UnpaidLeaveRecord> {
    const context = this.contexts.find((item) => item.employee.id === data.employeeId);
    const nowIso = new Date().toISOString();
    const existing = this.unpaidLeaves.find(
      (item) =>
        item.employeeId === data.employeeId &&
        item.periodYear === data.periodYear &&
        item.periodMonth === data.periodMonth,
    );
    if (existing) {
      existing.unpaidDays = data.unpaidDays;
      existing.reason = data.reason;
      existing.updatedAt = nowIso;
      return existing;
    }
    const created: UnpaidLeaveRecord = {
      id: randomUUID(),
      employeeId: data.employeeId,
      employeeCode: context?.employee.employeeCode ?? "",
      employeeName: context?.employee.fullName ?? "",
      periodYear: data.periodYear,
      periodMonth: data.periodMonth,
      unpaidDays: data.unpaidDays,
      reason: data.reason,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.unpaidLeaves.push(created);
    return created;
  }

  async deleteUnpaidLeave(employeeId: string, periodYear: number, periodMonth: number): Promise<boolean> {
    const index = this.unpaidLeaves.findIndex(
      (item) =>
        item.employeeId === employeeId &&
        item.periodYear === periodYear &&
        item.periodMonth === periodMonth,
    );
    if (index === -1) {
      return false;
    }
    this.unpaidLeaves.splice(index, 1);
    return true;
  }

  async listUnpaidLeaves(query: ListUnpaidLeaveQuery): Promise<ListUnpaidLeaveResult> {
    let filtered = this.unpaidLeaves.slice();
    if (query.periodYear !== undefined) {
      filtered = filtered.filter((item) => item.periodYear === query.periodYear);
    }
    if (query.periodMonth !== undefined) {
      filtered = filtered.filter((item) => item.periodMonth === query.periodMonth);
    }
    if (query.employeeId !== undefined) {
      filtered = filtered.filter((item) => item.employeeId === query.employeeId);
    }
    if (query.search) {
      const q = query.search.toLowerCase();
      filtered = filtered.filter(
        (item) =>
          item.employeeName.toLowerCase().includes(q) ||
          item.employeeCode.toLowerCase().includes(q),
      );
    }
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const start = (page - 1) * pageSize;
    return {
      items: filtered.slice(start, start + pageSize),
      total: filtered.length,
      page,
      pageSize,
    };
  }

  async upsertUnpaidLeaveEntriesAndSyncMonths(data: {
    employeeId: string;
    entries: Array<{
      leaveDate: string;
      periodYear: number;
      periodMonth: number;
      leavePortion: string;
      reason: string | null;
    }>;
  }): Promise<UnpaidLeaveEntry[]> {
    const context = this.contexts.find((item) => item.employee.id === data.employeeId);
    const nowIso = new Date().toISOString();
    const saved: UnpaidLeaveEntry[] = [];
    const affectedMonths = new Map<string, { periodYear: number; periodMonth: number }>();

    for (const entry of data.entries) {
      affectedMonths.set(`${entry.periodYear}-${entry.periodMonth}`, {
        periodYear: entry.periodYear,
        periodMonth: entry.periodMonth,
      });
      const existing = this.unpaidLeaveEntries.find(
        (item) => item.employeeId === data.employeeId && item.leaveDate === entry.leaveDate,
      );
      if (existing) {
        existing.leavePortion = entry.leavePortion;
        existing.reason = entry.reason;
        existing.updatedAt = nowIso;
        saved.push(existing);
      } else {
        const created: UnpaidLeaveEntry = {
          id: randomUUID(),
          employeeId: data.employeeId,
          employeeCode: context?.employee.employeeCode ?? "",
          employeeName: context?.employee.fullName ?? "",
          leaveDate: entry.leaveDate,
          periodYear: entry.periodYear,
          periodMonth: entry.periodMonth,
          leavePortion: entry.leavePortion,
          reason: entry.reason,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        this.unpaidLeaveEntries.push(created);
        saved.push(created);
      }
    }

    for (const month of affectedMonths.values()) {
      await this.syncMonthSummary(data.employeeId, month.periodYear, month.periodMonth);
    }
    return saved;
  }

  async deleteUnpaidLeaveEntryAndSyncMonth(
    employeeId: string,
    leaveDate: string,
    periodYear: number,
    periodMonth: number,
  ): Promise<boolean> {
    const index = this.unpaidLeaveEntries.findIndex(
      (item) => item.employeeId === employeeId && item.leaveDate === leaveDate,
    );
    if (index === -1) {
      return false;
    }
    this.unpaidLeaveEntries.splice(index, 1);
    await this.syncMonthSummary(employeeId, periodYear, periodMonth);
    return true;
  }

  async listUnpaidLeaveEntries(query: ListUnpaidLeaveEntriesQuery): Promise<ListUnpaidLeaveEntriesResult> {
    let filtered = this.unpaidLeaveEntries.slice();
    if (query.periodYear !== undefined) {
      filtered = filtered.filter((item) => item.periodYear === query.periodYear);
    }
    if (query.periodMonth !== undefined) {
      filtered = filtered.filter((item) => item.periodMonth === query.periodMonth);
    }
    if (query.employeeId !== undefined) {
      filtered = filtered.filter((item) => item.employeeId === query.employeeId);
    }
    if (query.search) {
      const q = query.search.toLowerCase();
      filtered = filtered.filter(
        (item) =>
          item.employeeName.toLowerCase().includes(q) ||
          item.employeeCode.toLowerCase().includes(q),
      );
    }
    filtered.sort((left, right) => left.leaveDate.localeCompare(right.leaveDate));
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const start = (page - 1) * pageSize;
    return {
      items: filtered.slice(start, start + pageSize),
      total: filtered.length,
      page,
      pageSize,
    };
  }

  private async syncMonthSummary(employeeId: string, periodYear: number, periodMonth: number) {
    const monthEntries = this.unpaidLeaveEntries.filter(
      (item) =>
        item.employeeId === employeeId &&
        item.periodYear === periodYear &&
        item.periodMonth === periodMonth,
    );
    const totalUnits = monthEntries.reduce(
      (sum, entry) => sum + parseUnpaidLeaveHalfDayUnits(entry.leavePortion),
      0n,
    );
    if (totalUnits === 0n) {
      await this.deleteUnpaidLeave(employeeId, periodYear, periodMonth);
      return;
    }
    const latestReason = monthEntries[monthEntries.length - 1]?.reason ?? null;
    await this.upsertUnpaidLeave({
      employeeId,
      periodYear,
      periodMonth,
      unpaidDays: formatHalfDayUnits(totalUnits),
      reason: latestReason,
    });
  }

  private toSummary(record: PayrollRecord): PayrollRecordSummary {
    const { components: _ignored, ...summary } = record;
    return summary;
  }
}

export class InMemoryPayrollRunRepository implements PayrollRunRepository {
  readonly runs: PayrollRun[] = [];
  private readonly completedBatchesByRun = new Map<string, Set<number>>();

  async createRun(data: CreatePayrollRunData): Promise<PayrollRun> {
    if (
      data.requestedEmployeeIds === null &&
      this.runs.some(
        (run) =>
          run.periodYear === data.periodYear &&
          run.periodMonth === data.periodMonth &&
          run.requestedEmployeeIds === null &&
          (run.status === "QUEUED" || run.status === "RUNNING"),
      )
    ) {
      throw Object.assign(new Error("Active payroll run already exists for period"), { code: "P2002" });
    }
    const nowIso = new Date().toISOString();
    const run: PayrollRun = {
      id: data.id,
      periodYear: data.periodYear,
      periodMonth: data.periodMonth,
      paydayDay: data.paydayDay,
      paydayDate: data.paydayDate,
      status: "QUEUED",
      requestedEmployeeIds: data.requestedEmployeeIds,
      totalEmployees: 0,
      totalBatches: 0,
      completedBatches: 0,
      createdCount: 0,
      recalculatedCount: 0,
      skippedCount: 0,
      skipped: [],
      errorMessage: null,
      startedAt: null,
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.runs.push(run);
    this.completedBatchesByRun.set(run.id, new Set());
    return structuredClone(run);
  }

  async findRunById(id: string): Promise<PayrollRun | null> {
    const found = this.runs.find((run) => run.id === id);
    return found ? structuredClone(found) : null;
  }

  async listRuns(query: ListPayrollRunsQuery): Promise<ListPayrollRunsResult> {
    let filtered = this.runs.slice();
    if (query.periodYear !== undefined) {
      filtered = filtered.filter((run) => run.periodYear === query.periodYear);
    }
    if (query.periodMonth !== undefined) {
      filtered = filtered.filter((run) => run.periodMonth === query.periodMonth);
    }
    if (query.status !== undefined) {
      filtered = filtered.filter((run) => run.status === query.status);
    }
    filtered.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const start = (page - 1) * pageSize;
    return {
      items: filtered.slice(start, start + pageSize).map((run) => structuredClone(run)),
      total: filtered.length,
      page,
      pageSize,
    };
  }

  async markRunRunning(
    runId: string,
    totalEmployees: number,
    totalBatches: number,
    startedAt: Date,
    initialSkipped: PayrollRunSkippedEntry[] = [],
  ): Promise<PayrollRun | null> {
    const run = this.runs.find((item) => item.id === runId);
    if (!run) { return null; }
    run.status = "RUNNING";
    run.totalEmployees = totalEmployees;
    run.totalBatches = totalBatches;
    run.skippedCount = initialSkipped.length;
    run.skipped = structuredClone(initialSkipped) as PayrollRunSkippedEntry[];
    run.startedAt = startedAt.toISOString();
    run.updatedAt = startedAt.toISOString();
    return structuredClone(run);
  }

  async markRunCompleted(runId: string, completedAt: Date): Promise<PayrollRun | null> {
    const run = this.runs.find((item) => item.id === runId);
    if (!run) { return null; }
    run.status = "COMPLETED";
    run.completedAt = completedAt.toISOString();
    run.updatedAt = completedAt.toISOString();
    return structuredClone(run);
  }

  async markRunFailed(runId: string, errorMessage: string, completedAt: Date): Promise<PayrollRun | null> {
    const run = this.runs.find((item) => item.id === runId);
    if (!run) { return null; }
    run.status = "FAILED";
    run.errorMessage = errorMessage;
    run.completedAt = completedAt.toISOString();
    run.updatedAt = completedAt.toISOString();
    return structuredClone(run);
  }

  async recordBatchOutcome(data: RecordPayrollBatchOutcomeData): Promise<void> {
    const run = this.runs.find((item) => item.id === data.runId);
    if (!run) { return; }
    const seen = this.completedBatchesByRun.get(run.id) ?? new Set<number>();
    if (!seen.has(data.batchIndex)) {
      seen.add(data.batchIndex);
      this.completedBatchesByRun.set(run.id, seen);
      run.completedBatches += 1;
      run.createdCount += data.createdCount;
      run.recalculatedCount += data.recalculatedCount;
      run.skippedCount += data.skipped.length;
      run.skipped.push(...(structuredClone(data.skipped) as PayrollRunSkippedEntry[]));
      if (run.totalBatches > 0 && run.completedBatches >= run.totalBatches) {
        run.status = "COMPLETED";
        run.completedAt = data.completedAt.toISOString();
      }
      run.updatedAt = data.completedAt.toISOString();
    }
  }
}

export class InMemoryPayrollQueue implements PayrollQueue {
  readonly runJobs: PayrollRunJobPayload[] = [];
  readonly batchJobs: PayrollBatchJobPayload[] = [];
  private service?: PayrollService;

  constructor(private readonly autoExecute = false) {}

  bindService(service: PayrollService) {
    this.service = service;
  }

  async enqueueRun(payload: PayrollRunJobPayload): Promise<void> {
    this.runJobs.push(payload);
    if (this.autoExecute && this.service) {
      await this.service.planRunBatches(payload.runId);
    }
  }

  async enqueueBatches(batches: readonly PayrollBatchJobPayload[]): Promise<void> {
    this.batchJobs.push(...batches);
    if (this.autoExecute && this.service) {
      for (const batch of batches) {
        await this.service.processBatch(batch);
      }
    }
  }
}

export type TestPayrollSetup = {
  repository: InMemoryPayrollRepository;
  service: PayrollService;
};
