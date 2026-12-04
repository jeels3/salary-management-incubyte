import { randomUUID } from "node:crypto";
import {
  calculateEligibleDays,
  computePaidDays,
  computePaydayDate,
  expandLeaveDateRange,
  formatHalfDayUnits,
  getPeriodBounds,
  isDateWithinEmploymentPeriod,
  parseLeavePortionHalfDayUnits,
  parseStrictCalendarIsoDate,
  parseUnpaidLeaveHalfDayUnits,
} from "../domain/payroll-calendar.js";
import { calculateMonthlyPayroll } from "../domain/payroll-calculator.js";
import { PayrollError } from "../domain/payroll.errors.js";
import {
  buildSalarySlip,
  buildSalarySlipFilename,
  type SalarySlipPdfRenderer,
} from "../domain/salary-slip.js";
import type { PayrollBatchJobPayload, PayrollQueue } from "../domain/payroll-queue.js";
import type {
  PayrollEligibleEmployeeContext,
  PayrollRepository,
  PayrollRunRepository,
  SavePayrollRecordData,
} from "../domain/payroll.repository.js";
import type {
  BulkFinalizePayrollInput,
  BulkFinalizePayrollResult,
  EmployeeNextSalary,
  GeneratePayrollInput,
  GeneratePayrollResult,
  ListPayrollQuery,
  ListPayrollResult,
  ListPayrollRunsQuery,
  ListPayrollRunsResult,
  ListUnpaidLeaveEntriesQuery,
  ListUnpaidLeaveEntriesResult,
  ListUnpaidLeaveQuery,
  ListUnpaidLeaveResult,
  NextSalaryUnavailableReason,
  PayrollRecord,
  PayrollRecordSummary,
  PayrollRun,
  PayrollRunSkippedEntry,
  RecordUnpaidLeaveDatesInput,
  SalarySlip,
  SalarySlipPdfDocument,
  SkippedPayrollEmployee,
  UnpaidLeaveEntry,
  UnpaidLeaveRecord,
  UpsertUnpaidLeaveInput,
} from "../domain/payroll.types.js";

const PAYROLL_CONTEXT_BATCH_SIZE = 200;
const PAYROLL_PLANNING_PAGE_SIZE = 2500;

export class PayrollService {
  constructor(
    private readonly repository: PayrollRepository,
    private readonly now: () => Date = () => new Date(),
    private readonly pdfRenderer?: SalarySlipPdfRenderer,
    private readonly runRepository?: PayrollRunRepository,
    private readonly queue?: PayrollQueue,
    private readonly batchSize: number = PAYROLL_CONTEXT_BATCH_SIZE,
  ) {}

  async startGeneration(input: GeneratePayrollInput): Promise<PayrollRun> {
    if (!this.runRepository || !this.queue) {
      throw new PayrollError("PAYROLL_QUEUE_UNAVAILABLE", "Payroll queue infrastructure is not configured");
    }
    getPeriodBounds(input.periodYear, input.periodMonth);
    const paydayDate = computePaydayDate(input.periodYear, input.periodMonth, input.paydayDay);
    const requestedEmployeeIds = input.employeeIds ? Array.from(new Set(input.employeeIds)) : null;

    let run: PayrollRun;
    try {
      run = await this.runRepository.createRun({
        id: randomUUID(),
        periodYear: input.periodYear,
        periodMonth: input.periodMonth,
        paydayDay: input.paydayDay,
        paydayDate,
        requestedEmployeeIds,
      });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
        throw new PayrollError(
          "PAYROLL_RUN_IN_PROGRESS",
          "A payroll generation run is already queued or running for this period",
        );
      }
      throw error;
    }

    try {
      await this.queue.enqueueRun({ runId: run.id });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to enqueue payroll run";
      await this.runRepository.markRunFailed(run.id, message, this.now());
      throw new PayrollError("PAYROLL_QUEUE_UNAVAILABLE", "Failed to enqueue payroll generation run");
    }

    return run;
  }

  async planRunBatches(runId: string): Promise<void> {
    if (!this.runRepository || !this.queue) {
      throw new PayrollError("PAYROLL_QUEUE_UNAVAILABLE", "Payroll queue infrastructure is not configured");
    }
    const run = await this.runRepository.findRunById(runId);
    if (!run || run.status === "COMPLETED" || run.status === "FAILED") {
      return;
    }

    try {
      const { periodStart, periodEnd } = getPeriodBounds(run.periodYear, run.periodMonth);
      const eligibleIds: string[] = [];
      let afterEmployeeId: string | undefined;

      while (true) {
        const pageIds = await this.repository.findEligibleEmployeeIdsForPeriod(periodStart, periodEnd, {
          limit: PAYROLL_PLANNING_PAGE_SIZE,
          ...(run.requestedEmployeeIds ? { employeeIds: run.requestedEmployeeIds } : {}),
          ...(afterEmployeeId ? { afterEmployeeId } : {}),
        });
        if (pageIds.length === 0) { break; }
        eligibleIds.push(...pageIds);
        if (pageIds.length < PAYROLL_PLANNING_PAGE_SIZE) { break; }
        afterEmployeeId = pageIds[pageIds.length - 1];
      }

      const eligibleSet = new Set(eligibleIds);
      const finalized = this.repository.findFinalizedEmployeesForPeriod
        ? await this.repository.findFinalizedEmployeesForPeriod(
            run.periodYear,
            run.periodMonth,
            run.requestedEmployeeIds ?? undefined,
          )
        : [];
      const finalizedIds = new Set<string>();
      const initialSkipped: PayrollRunSkippedEntry[] = [];
      const periodLabel = `${run.periodYear}-${String(run.periodMonth).padStart(2, "0")}`;

      for (const item of finalized) {
        if (!eligibleSet.has(item.employeeId) || finalizedIds.has(item.employeeId)) {
          continue;
        }
        finalizedIds.add(item.employeeId);
        initialSkipped.push({
          employeeId: item.employeeId,
          employeeCode: item.employeeCode,
          employeeName: item.employeeName,
          reason: "ALREADY_FINALIZED",
          detail: `Payroll record for ${periodLabel} is already finalized and immutable.`,
        });
      }

      const pendingEmployeeIds = eligibleIds.filter((id) => !finalizedIds.has(id));
      const ratesByCurrency = pendingEmployeeIds.length > 0 && this.repository.findAllApplicableRates
        ? Object.fromEntries(await this.repository.findAllApplicableRates(periodEnd))
        : undefined;

      const batches: PayrollBatchJobPayload[] = [];
      for (let offset = 0; offset < pendingEmployeeIds.length; offset += this.batchSize) {
        batches.push({
          runId: run.id,
          batchIndex: batches.length,
          employeeIds: pendingEmployeeIds.slice(offset, offset + this.batchSize),
          ...(ratesByCurrency !== undefined ? { ratesByCurrency } : {}),
        });
      }

      await this.runRepository.markRunRunning(
        run.id,
        eligibleIds.length,
        batches.length,
        this.now(),
        initialSkipped,
      );
      if (batches.length === 0) {
        await this.runRepository.markRunCompleted(run.id, this.now());
        return;
      }
      await this.queue.enqueueBatches(batches);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Payroll run planning failed";
      await this.runRepository.markRunFailed(run.id, message, this.now());
      throw error;
    }
  }

  async processBatch(payload: PayrollBatchJobPayload): Promise<void> {
    if (!this.runRepository) {
      throw new PayrollError("PAYROLL_QUEUE_UNAVAILABLE", "Payroll queue infrastructure is not configured");
    }
    const run = await this.runRepository.findRunById(payload.runId);
    if (!run || run.status === "FAILED" || payload.employeeIds.length === 0) {
      return;
    }

    const { periodStart, periodEnd, calendarDaysInMonth } = getPeriodBounds(
      run.periodYear,
      run.periodMonth,
    );
    const contexts = await this.repository.findEligibleContextsForPeriod(periodStart, periodEnd, {
      limit: payload.employeeIds.length,
      employeeIds: payload.employeeIds,
    });

    const allRatesLoaded = payload.ratesByCurrency !== undefined;
    const ratesByCurrency = new Map<string, { id: string; ratePerUsd: string }>(
      allRatesLoaded ? Object.entries(payload.ratesByCurrency!) : [],
    );
    const checkedCurrencies = new Set<string>();
    const pageResult = await this.processContextsPage({
      contexts,
      periodYear: run.periodYear,
      periodMonth: run.periodMonth,
      periodStart,
      periodEnd,
      calendarDaysInMonth,
      paydayDay: run.paydayDay,
      paydayDate: run.paydayDate,
      calculatedAt: this.now(),
      ratesByCurrency,
      checkedCurrencies,
      allRatesLoaded,
      skipRecordSummaries: true,
    });

    await this.runRepository.recordBatchOutcome({
      runId: run.id,
      batchIndex: payload.batchIndex,
      createdCount: pageResult.createdCount,
      recalculatedCount: pageResult.recalculatedCount,
      skipped: pageResult.skippedDetailed,
      completedAt: this.now(),
    });
  }

  async getRunById(runId: string): Promise<PayrollRun> {
    if (!this.runRepository) {
      throw new PayrollError("PAYROLL_QUEUE_UNAVAILABLE", "Payroll queue infrastructure is not configured");
    }
    const run = await this.runRepository.findRunById(runId);
    if (!run) {
      throw new PayrollError("PAYROLL_RUN_NOT_FOUND", "Payroll run was not found");
    }
    return run;
  }

  async listRuns(query: ListPayrollRunsQuery = {}): Promise<ListPayrollRunsResult> {
    if (!this.runRepository) {
      throw new PayrollError("PAYROLL_QUEUE_UNAVAILABLE", "Payroll queue infrastructure is not configured");
    }
    return this.runRepository.listRuns(query);
  }

  async markRunFailed(runId: string, errorMessage: string): Promise<void> {
    if (!this.runRepository) { return; }
    await this.runRepository.markRunFailed(runId, errorMessage, this.now());
  }

  async generate(input: GeneratePayrollInput): Promise<GeneratePayrollResult> {
    const { periodStart, periodEnd, calendarDaysInMonth } = getPeriodBounds(
      input.periodYear,
      input.periodMonth,
    );
    const paydayDate = computePaydayDate(input.periodYear, input.periodMonth, input.paydayDay);

    const calculatedAt = this.now();
    const records: PayrollRecordSummary[] = [];
    const skipped: SkippedPayrollEmployee[] = [];
    const ratesByCurrency = new Map<string, { id: string; ratePerUsd: string }>();
    const checkedCurrencies = new Set<string>();
    let createdCount = 0;
    let recalculatedCount = 0;
    let afterEmployeeId: string | undefined;

    while (true) {
      const contexts = await this.repository.findEligibleContextsForPeriod(periodStart, periodEnd, {
        limit: PAYROLL_CONTEXT_BATCH_SIZE,
        ...(input.employeeIds ? { employeeIds: input.employeeIds } : {}),
        ...(afterEmployeeId ? { afterEmployeeId } : {}),
      });
      if (contexts.length === 0) { break; }

      const pageResult = await this.processContextsPage({
        contexts,
        periodYear: input.periodYear,
        periodMonth: input.periodMonth,
        periodStart,
        periodEnd,
        calendarDaysInMonth,
        paydayDay: input.paydayDay,
        paydayDate,
        calculatedAt,
        ratesByCurrency,
        checkedCurrencies,
      });
      createdCount += pageResult.createdCount;
      recalculatedCount += pageResult.recalculatedCount;
      records.push(...pageResult.records);
      skipped.push(
        ...pageResult.skippedDetailed.map(({ employeeId, employeeCode, reason }) => ({
          employeeId,
          employeeCode,
          reason,
        })),
      );

      if (contexts.length < PAYROLL_CONTEXT_BATCH_SIZE) { break; }
      afterEmployeeId = contexts[contexts.length - 1]!.employee.id;
    }

    records.sort((left, right) => left.employeeCodeSnapshot.localeCompare(right.employeeCodeSnapshot));
    skipped.sort((left, right) => left.employeeCode.localeCompare(right.employeeCode));

    return {
      periodYear: input.periodYear,
      periodMonth: input.periodMonth,
      paydayDay: input.paydayDay,
      paydayDate,
      createdCount,
      recalculatedCount,
      skippedCount: skipped.length,
      records,
      skipped,
    };
  }

  private async processContextsPage(params: {
    contexts: PayrollEligibleEmployeeContext[];
    periodYear: number;
    periodMonth: number;
    periodStart: string;
    periodEnd: string;
    calendarDaysInMonth: number;
    paydayDay: number;
    paydayDate: string;
    calculatedAt: Date;
    ratesByCurrency: Map<string, { id: string; ratePerUsd: string }>;
    checkedCurrencies: Set<string>;
    allRatesLoaded?: boolean;
    skipRecordSummaries?: boolean;
  }): Promise<{
    createdCount: number;
    recalculatedCount: number;
    records: PayrollRecordSummary[];
    skippedDetailed: PayrollRunSkippedEntry[];
  }> {
    if (!params.allRatesLoaded) {
      const currencyCodes = Array.from(new Set(params.contexts
        .map((context) => context.salaryStructure?.currencyCode)
        .filter((code): code is string => typeof code === "string" && !params.checkedCurrencies.has(code))));
      if (currencyCodes.length > 0) {
        const rates = await this.repository.findApplicableRatesByCurrency(currencyCodes, params.periodEnd);
        for (const code of currencyCodes) { params.checkedCurrencies.add(code); }
        for (const [code, rate] of rates) { params.ratesByCurrency.set(code, rate); }
      }
    }

    const drafts: SavePayrollRecordData[] = [];
    const skippedDetailed: PayrollRunSkippedEntry[] = [];
    for (const context of params.contexts) {
      const outcome = this.prepareDraft({
        context,
        periodYear: params.periodYear,
        periodMonth: params.periodMonth,
        periodStart: params.periodStart,
        periodEnd: params.periodEnd,
        calendarDaysInMonth: params.calendarDaysInMonth,
        paydayDay: params.paydayDay,
        paydayDate: params.paydayDate,
        calculatedAt: params.calculatedAt,
        ratesByCurrency: params.ratesByCurrency,
      });
      if (outcome.type === "skipped") { skippedDetailed.push(outcome.skipped); }
      else { drafts.push(outcome.data); }
    }

    let createdCount = 0;
    let recalculatedCount = 0;
    const records: PayrollRecordSummary[] = [];
    const finalizedDetail = `Payroll record for ${params.periodYear}-${String(params.periodMonth).padStart(2, "0")} is already finalized and immutable.`;

    if (drafts.length > 0 && params.skipRecordSummaries && this.repository.upsertDraftBatch) {
      const batchOutcome = await this.repository.upsertDraftBatch(drafts);
      createdCount = batchOutcome.createdCount;
      recalculatedCount = batchOutcome.recalculatedCount;
      for (const item of batchOutcome.alreadyFinalized) {
        skippedDetailed.push({
          employeeId: item.employeeId,
          employeeCode: item.employeeCode,
          employeeName: item.employeeName,
          reason: "ALREADY_FINALIZED",
          detail: finalizedDetail,
        });
      }
    } else {
      const savedDrafts = drafts.length > 0 ? await this.repository.upsertDraftRecords(drafts) : [];
      for (const outcome of savedDrafts) {
        if (outcome.action === "already_finalized") {
          skippedDetailed.push({
            employeeId: outcome.employeeId,
            employeeCode: outcome.employeeCode,
            employeeName: outcome.employeeName,
            reason: "ALREADY_FINALIZED",
            detail: finalizedDetail,
          });
        } else {
          if (outcome.action === "created") { createdCount += 1; }
          else { recalculatedCount += 1; }
          records.push(outcome.record);
        }
      }
    }

    return { createdCount, recalculatedCount, records, skippedDetailed };
  }

  async recalculateById(id: string): Promise<PayrollRecord> {
    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new PayrollError("PAYROLL_NOT_FOUND", "Payroll record was not found");
    }
    if (existing.status === "FINALIZED") {
      throw new PayrollError("PAYROLL_ALREADY_FINALIZED", "Finalized payroll records are immutable");
    }

    const { periodStart, periodEnd, calendarDaysInMonth } = getPeriodBounds(
      existing.periodYear,
      existing.periodMonth,
    );
    const context = await this.repository.findContextByEmployeeAndPeriod(
      existing.employeeId,
      periodStart,
      periodEnd,
    );
    if (!context || !context.employmentPeriod) {
      throw new PayrollError("EMPLOYEE_NOT_ELIGIBLE", "Employee is not eligible for this payroll period");
    }
    if (!context.salaryStructure) {
      throw new PayrollError(
        "NO_ACTIVE_SALARY_STRUCTURE",
        "Employee has no active salary structure for this period",
      );
    }

    const eligibleDays = calculateEligibleDays(
      periodStart,
      periodEnd,
      context.employmentPeriod.startDate,
      context.employmentPeriod.endDate,
    );
    if (eligibleDays <= 0) {
      throw new PayrollError("EMPLOYEE_NOT_ELIGIBLE", "Employee has no eligible days in this period");
    }

    const ratesByCurrency = await this.repository.findApplicableRatesByCurrency(
      [context.salaryStructure.currencyCode],
      periodEnd,
    );
    const applicableFxRate =
      context.salaryStructure.currencyCode === "USD"
        ? { id: null, ratePerUsd: "1" }
        : (ratesByCurrency.get(context.salaryStructure.currencyCode) ?? null);

    const calculated = calculateMonthlyPayroll({
      periodYear: existing.periodYear,
      periodMonth: existing.periodMonth,
      currencyCode: context.salaryStructure.currencyCode,
      currencyPrecision: context.salaryStructure.currencyPrecision,
      eligibleDays,
      unpaidLeaveDays: context.unpaidLeaveDays ?? "0",
      calendarDaysInMonth,
      components: context.salaryStructure.components,
      applicableFxRate,
    });

    await this.repository.upsertDraftRecord({
      employeeId: context.employee.id,
      employmentPeriodId: context.employmentPeriod.id,
      salaryStructureId: context.salaryStructure.id,
      fxRateId: calculated.fxRateId,
      periodYear: existing.periodYear,
      periodMonth: existing.periodMonth,
      paydayDay: existing.paydayDay,
      paydayDate: existing.paydayDate,
      employeeCodeSnapshot: context.employee.employeeCode,
      employeeNameSnapshot: context.employee.fullName,
      countrySnapshot: context.employee.country,
      departmentSnapshot: context.employee.department,
      jobTitleSnapshot: context.employee.jobTitle,
      employmentTypeSnapshot: context.employee.employmentType,
      eligibleDays: calculated.eligibleDays,
      unpaidLeaveDays: calculated.unpaidLeaveDays,
      paidDays: calculated.paidDays,
      calendarDaysInMonth: calculated.calendarDaysInMonth,
      currencyCode: calculated.currencyCode,
      appliedFxRate: calculated.appliedFxRate,
      grossAmount: calculated.grossAmount,
      deductionsAmount: calculated.deductionsAmount,
      netAmount: calculated.netAmount,
      employerContributionsAmount: calculated.employerContributionsAmount,
      ctcAmount: calculated.ctcAmount,
      grossUsd: calculated.grossUsd,
      deductionsUsd: calculated.deductionsUsd,
      netUsd: calculated.netUsd,
      employerContributionsUsd: calculated.employerContributionsUsd,
      ctcUsd: calculated.ctcUsd,
      calculatedAt: this.now(),
      components: calculated.components,
    });

    const updated = await this.repository.findById(existing.id);
    if (!updated) {
      throw new PayrollError("PAYROLL_NOT_FOUND", "Payroll record was not found");
    }
    return updated;
  }

  async updateDraftPayday(id: string, paydayDay: number): Promise<PayrollRecord> {
    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new PayrollError("PAYROLL_NOT_FOUND", "Payroll record was not found");
    }
    if (existing.status === "FINALIZED") {
      throw new PayrollError("PAYROLL_ALREADY_FINALIZED", "Finalized payroll records are immutable");
    }
    const paydayDate = computePaydayDate(existing.periodYear, existing.periodMonth, paydayDay);
    const updated = await this.repository.updateDraftPayday(id, paydayDay, paydayDate);
    if (!updated) {
      throw new PayrollError("PAYROLL_NOT_FOUND", "Payroll record was not found");
    }
    return updated;
  }

  async finalizeById(id: string): Promise<PayrollRecord> {
    const result = await this.repository.finalizeById(id, this.now());
    if (result.status === "not_found") {
      throw new PayrollError("PAYROLL_NOT_FOUND", "Payroll record was not found");
    }
    if (result.status === "already_finalized") {
      throw new PayrollError("PAYROLL_ALREADY_FINALIZED", "Payroll record is already finalized");
    }
    return result.record;
  }

  async bulkFinalize(input: BulkFinalizePayrollInput): Promise<BulkFinalizePayrollResult> {
    getPeriodBounds(input.periodYear, input.periodMonth);
    return this.repository.bulkFinalizeForPeriod(
      input.periodYear,
      input.periodMonth,
      this.now(),
      input.employeeIds,
    );
  }

  async list(query: ListPayrollQuery): Promise<ListPayrollResult> {
    return this.repository.list(query);
  }

  async getById(id: string): Promise<PayrollRecord> {
    const record = await this.repository.findById(id);
    if (!record) {
      throw new PayrollError("PAYROLL_NOT_FOUND", "Payroll record was not found");
    }
    return record;
  }

  async getSalarySlipByEmployeeAndPeriod(
    employeeId: string,
    periodYear: number,
    periodMonth: number,
  ): Promise<SalarySlip> {
    getPeriodBounds(periodYear, periodMonth);
    const record = await this.repository.findRecordByEmployeeAndPeriod(
      employeeId,
      periodYear,
      periodMonth,
    );
    if (!record) {
      const exists = await this.repository.employeeExists(employeeId);
      if (!exists) {
        throw new PayrollError("EMPLOYEE_NOT_FOUND", "Employee not found");
      }
      throw new PayrollError(
        "SALARY_SLIP_NOT_FOUND",
        "Employee was not paid for the selected month",
      );
    }
    return buildSalarySlip(record, this.now());
  }

  async getSalarySlipByPayrollId(id: string): Promise<SalarySlip> {
    const record = await this.repository.findById(id);
    if (!record) {
      throw new PayrollError("PAYROLL_NOT_FOUND", "Payroll record was not found");
    }
    return buildSalarySlip(record, this.now());
  }

  async generateSalarySlipPdfByEmployeeAndPeriod(
    employeeId: string,
    periodYear: number,
    periodMonth: number,
  ): Promise<SalarySlipPdfDocument> {
    const slip = await this.getSalarySlipByEmployeeAndPeriod(employeeId, periodYear, periodMonth);
    return this.renderSalarySlipPdf(slip);
  }

  async generateSalarySlipPdfByPayrollId(id: string): Promise<SalarySlipPdfDocument> {
    const slip = await this.getSalarySlipByPayrollId(id);
    return this.renderSalarySlipPdf(slip);
  }

  private async renderSalarySlipPdf(slip: SalarySlip): Promise<SalarySlipPdfDocument> {
    if (!this.pdfRenderer) {
      throw new Error("Salary slip PDF renderer is not configured");
    }
    const content = await this.pdfRenderer.render(slip);
    return {
      filename: buildSalarySlipFilename(slip),
      content,
    };
  }

  async listUnpaidLeaves(query: ListUnpaidLeaveQuery): Promise<ListUnpaidLeaveResult> {
    return this.repository.listUnpaidLeaves(query);
  }

  async listUnpaidLeaveEntries(query: ListUnpaidLeaveEntriesQuery): Promise<ListUnpaidLeaveEntriesResult> {
    return this.repository.listUnpaidLeaveEntries(query);
  }

  async recordUnpaidLeaveDates(input: RecordUnpaidLeaveDatesInput): Promise<UnpaidLeaveEntry[]> {
    const endDate = input.endDate ?? input.startDate;
    const expandedDates = expandLeaveDateRange(input.startDate, endDate);
    const portionUnits = parseLeavePortionHalfDayUnits(input.leavePortion ?? "1");
    if (expandedDates.length > 1 && portionUnits !== 2n) {
      throw new PayrollError(
        "INVALID_UNPAID_LEAVE_DAYS",
        "Multi-day unpaid leave ranges must use full days (1 day per date)",
      );
    }
    const leavePortion = formatHalfDayUnits(portionUnits);
    const reason = input.reason?.trim() || null;

    const schedule = await this.repository.findEmployeeScheduleContext(input.employeeId);
    if (!schedule) {
      throw new PayrollError("EMPLOYEE_NOT_FOUND", "Employee not found");
    }

    for (const dateIso of expandedDates) {
      const covered = schedule.employmentPeriods.some((period) =>
        isDateWithinEmploymentPeriod(dateIso, period.startDate, period.endDate),
      );
      if (!covered) {
        throw new PayrollError(
          "EMPLOYEE_NOT_ELIGIBLE",
          `Leave date ${dateIso} is outside the employee's active employment periods`,
        );
      }
    }

    const entriesToPersist: Array<{
      leaveDate: string;
      periodYear: number;
      periodMonth: number;
      leavePortion: string;
      reason: string | null;
    }> = [];
    const datesByMonth = new Map<string, { periodYear: number; periodMonth: number; dates: Set<string> }>();

    for (const dateIso of expandedDates) {
      const parsed = parseStrictCalendarIsoDate(dateIso);
      const monthKey = `${parsed.year}-${parsed.month}`;
      let monthBucket = datesByMonth.get(monthKey);
      if (!monthBucket) {
        monthBucket = { periodYear: parsed.year, periodMonth: parsed.month, dates: new Set() };
        datesByMonth.set(monthKey, monthBucket);
      }
      monthBucket.dates.add(parsed.isoDate);
      entriesToPersist.push({
        leaveDate: parsed.isoDate,
        periodYear: parsed.year,
        periodMonth: parsed.month,
        leavePortion,
        reason,
      });
    }

    const draftsToRecalculate: string[] = [];

    for (const bucket of datesByMonth.values()) {
      const existingRecord = schedule.records.find(
        (record) =>
          record.periodYear === bucket.periodYear && record.periodMonth === bucket.periodMonth,
      );
      if (existingRecord?.status === "FINALIZED") {
        throw new PayrollError(
          "PAYROLL_ALREADY_FINALIZED",
          "Finalized payroll records are immutable; unpaid leave cannot be modified",
        );
      }

      const { periodStart, periodEnd, calendarDaysInMonth } = getPeriodBounds(
        bucket.periodYear,
        bucket.periodMonth,
      );
      const eligibleDays = schedule.employmentPeriods.reduce(
        (maxDays, period) =>
          Math.max(maxDays, calculateEligibleDays(periodStart, periodEnd, period.startDate, period.endDate)),
        0,
      );
      if (eligibleDays <= 0) {
        throw new PayrollError("EMPLOYEE_NOT_ELIGIBLE", "Employee has no eligible days in this period");
      }

      const existingEntries = await this.repository.listUnpaidLeaveEntries({
        employeeId: input.employeeId,
        periodYear: bucket.periodYear,
        periodMonth: bucket.periodMonth,
        page: 1,
        pageSize: 100,
      });
      const existingOtherUnits = existingEntries.items
        .filter((entry) => !bucket.dates.has(entry.leaveDate))
        .reduce((sum, entry) => sum + parseUnpaidLeaveHalfDayUnits(entry.leavePortion), 0n);
      const newUnits = portionUnits * BigInt(bucket.dates.size);
      const paidSummary = computePaidDays(
        eligibleDays,
        formatHalfDayUnits(existingOtherUnits + newUnits),
      );

      if (existingRecord?.status === "DRAFT") {
        const context = await this.repository.findContextByEmployeeAndPeriod(
          input.employeeId,
          periodStart,
          periodEnd,
        );
        if (context?.salaryStructure) {
          calculateMonthlyPayroll({
            periodYear: bucket.periodYear,
            periodMonth: bucket.periodMonth,
            currencyCode: context.salaryStructure.currencyCode,
            currencyPrecision: context.salaryStructure.currencyPrecision,
            eligibleDays,
            unpaidLeaveDays: paidSummary.unpaidLeaveDays,
            calendarDaysInMonth,
            components: context.salaryStructure.components,
            applicableFxRate: null,
          });
        }
        draftsToRecalculate.push(existingRecord.id);
      }
    }

    const saved = await this.repository.upsertUnpaidLeaveEntriesAndSyncMonths({
      employeeId: input.employeeId,
      entries: entriesToPersist,
    });

    for (const draftId of draftsToRecalculate) {
      await this.recalculateById(draftId);
    }

    return saved;
  }

  async deleteUnpaidLeaveEntry(employeeId: string, leaveDate: string): Promise<void> {
    const parsed = parseStrictCalendarIsoDate(leaveDate);
    const existingRecord = await this.repository.findRecordByEmployeeAndPeriod(
      employeeId,
      parsed.year,
      parsed.month,
    );
    if (existingRecord?.status === "FINALIZED") {
      throw new PayrollError(
        "PAYROLL_ALREADY_FINALIZED",
        "Finalized payroll records are immutable; unpaid leave cannot be deleted",
      );
    }
    const deleted = await this.repository.deleteUnpaidLeaveEntryAndSyncMonth(
      employeeId,
      parsed.isoDate,
      parsed.year,
      parsed.month,
    );
    if (!deleted) {
      throw new PayrollError("UNPAID_LEAVE_NOT_FOUND", "Unpaid leave date entry was not found");
    }
    if (existingRecord?.status === "DRAFT") {
      await this.recalculateById(existingRecord.id);
    }
  }

  async upsertUnpaidLeave(input: UpsertUnpaidLeaveInput): Promise<UnpaidLeaveRecord> {
    const { periodStart, periodEnd, calendarDaysInMonth } = getPeriodBounds(
      input.periodYear,
      input.periodMonth,
    );
    const context = await this.repository.findContextByEmployeeAndPeriod(
      input.employeeId,
      periodStart,
      periodEnd,
    );
    if (!context) {
      throw new PayrollError("EMPLOYEE_NOT_FOUND", "Employee not found");
    }
    if (!context.employmentPeriod) {
      throw new PayrollError("EMPLOYEE_NOT_ELIGIBLE", "Employee is not eligible for this payroll period");
    }
    const eligibleDays = calculateEligibleDays(
      periodStart,
      periodEnd,
      context.employmentPeriod.startDate,
      context.employmentPeriod.endDate,
    );
    if (eligibleDays <= 0) {
      throw new PayrollError("EMPLOYEE_NOT_ELIGIBLE", "Employee has no eligible days in this period");
    }

    const paidSummary = computePaidDays(eligibleDays, input.unpaidDays);

    const existingRecord = await this.repository.findRecordByEmployeeAndPeriod(
      input.employeeId,
      input.periodYear,
      input.periodMonth,
    );
    if (existingRecord?.status === "FINALIZED") {
      throw new PayrollError(
        "PAYROLL_ALREADY_FINALIZED",
        "Finalized payroll records are immutable; unpaid leave cannot be modified",
      );
    }

    if (existingRecord?.status === "DRAFT" && context.salaryStructure) {
      calculateMonthlyPayroll({
        periodYear: input.periodYear,
        periodMonth: input.periodMonth,
        currencyCode: context.salaryStructure.currencyCode,
        currencyPrecision: context.salaryStructure.currencyPrecision,
        eligibleDays,
        unpaidLeaveDays: paidSummary.unpaidLeaveDays,
        calendarDaysInMonth,
        components: context.salaryStructure.components,
        applicableFxRate: null,
      });
    }

    const saved = await this.repository.upsertUnpaidLeave({
      employeeId: input.employeeId,
      periodYear: input.periodYear,
      periodMonth: input.periodMonth,
      unpaidDays: paidSummary.unpaidLeaveDays,
      reason: input.reason?.trim() || null,
    });

    if (existingRecord?.status === "DRAFT" && context.salaryStructure) {
      await this.recalculateById(existingRecord.id);
    }

    return saved;
  }

  async deleteUnpaidLeave(employeeId: string, periodYear: number, periodMonth: number): Promise<void> {
    getPeriodBounds(periodYear, periodMonth);
    const existingRecord = await this.repository.findRecordByEmployeeAndPeriod(
      employeeId,
      periodYear,
      periodMonth,
    );
    if (existingRecord?.status === "FINALIZED") {
      throw new PayrollError(
        "PAYROLL_ALREADY_FINALIZED",
        "Finalized payroll records are immutable; unpaid leave cannot be deleted",
      );
    }
    const deleted = await this.repository.deleteUnpaidLeave(employeeId, periodYear, periodMonth);
    if (!deleted) {
      throw new PayrollError("UNPAID_LEAVE_NOT_FOUND", "Unpaid leave record was not found");
    }
    if (existingRecord?.status === "DRAFT") {
      await this.recalculateById(existingRecord.id);
    }
  }

  async getNextSalary(employeeId: string): Promise<EmployeeNextSalary> {
    const schedule = await this.repository.findEmployeeScheduleContext(employeeId);
    if (!schedule) {
      throw new PayrollError("EMPLOYEE_NOT_FOUND", "Employee not found");
    }

    const todayIso = this.now().toISOString().slice(0, 10);
    const sortedRecords = schedule.records
      .slice()
      .sort((a, b) => a.periodYear - b.periodYear || a.periodMonth - b.periodMonth);

    const nextDraft = sortedRecords.find((record) => record.status === "DRAFT");
    if (nextDraft) {
      return this.toScheduledNextSalary(nextDraft);
    }

    const upcomingFinalized = sortedRecords.find(
      (record) => record.status === "FINALIZED" && record.paydayDate >= todayIso,
    );
    if (upcomingFinalized) {
      return this.toScheduledNextSalary(upcomingFinalized);
    }

    const finalizedPeriods = new Set(
      sortedRecords
        .filter((record) => record.status === "FINALIZED")
        .map((record) => `${record.periodYear}-${record.periodMonth}`),
    );

    const candidates = this.buildCandidateMonths(todayIso, schedule.employmentPeriods);
    let lastUnavailableReason: NextSalaryUnavailableReason =
      schedule.status === "INACTIVE" ? "INACTIVE_EMPLOYEE" : "NOT_ELIGIBLE";
    let lastCandidatePeriod: { year: number; month: number } | null = null;

    for (const candidate of candidates) {
      if (finalizedPeriods.has(`${candidate.year}-${candidate.month}`)) {
        continue;
      }
      const { periodStart, periodEnd, calendarDaysInMonth } = getPeriodBounds(
        candidate.year,
        candidate.month,
      );
      const hasEligibleDays = schedule.employmentPeriods.some(
        (period) => calculateEligibleDays(periodStart, periodEnd, period.startDate, period.endDate) > 0,
      );
      if (!hasEligibleDays) {
        continue;
      }

      lastCandidatePeriod = candidate;
      const context = await this.repository.findContextByEmployeeAndPeriod(
        employeeId,
        periodStart,
        periodEnd,
      );
      if (!context || !context.employmentPeriod) {
        lastUnavailableReason = "NOT_ELIGIBLE";
        continue;
      }
      if (!context.salaryStructure) {
        lastUnavailableReason = "NO_ACTIVE_SALARY_STRUCTURE";
        continue;
      }

      const eligibleDays = calculateEligibleDays(
        periodStart,
        periodEnd,
        context.employmentPeriod.startDate,
        context.employmentPeriod.endDate,
      );
      if (eligibleDays <= 0) {
        lastUnavailableReason = "NOT_ELIGIBLE";
        continue;
      }

      const ratesByCurrency = await this.repository.findApplicableRatesByCurrency(
        [context.salaryStructure.currencyCode],
        periodEnd,
      );
      const applicableFxRate =
        context.salaryStructure.currencyCode === "USD"
          ? { id: null, ratePerUsd: "1" }
          : (ratesByCurrency.get(context.salaryStructure.currencyCode) ?? null);

      try {
        const calculated = calculateMonthlyPayroll({
          periodYear: candidate.year,
          periodMonth: candidate.month,
          currencyCode: context.salaryStructure.currencyCode,
          currencyPrecision: context.salaryStructure.currencyPrecision,
          eligibleDays,
          unpaidLeaveDays: context.unpaidLeaveDays ?? "0",
          calendarDaysInMonth,
          components: context.salaryStructure.components,
          applicableFxRate,
        });
        return {
          availability: "PROJECTED",
          source: "PROJECTED",
          payrollRecordId: null,
          payrollStatus: null,
          periodYear: candidate.year,
          periodMonth: candidate.month,
          paydayDate: null,
          paydayWindowStart: computePaydayDate(candidate.year, candidate.month, 1),
          paydayWindowEnd: computePaydayDate(candidate.year, candidate.month, 28),
          eligibleDays: calculated.eligibleDays,
          unpaidLeaveDays: calculated.unpaidLeaveDays,
          paidDays: calculated.paidDays,
          calendarDaysInMonth: calculated.calendarDaysInMonth,
          currencyCode: calculated.currencyCode,
          appliedFxRate: calculated.appliedFxRate,
          grossAmount: calculated.grossAmount,
          deductionsAmount: calculated.deductionsAmount,
          netAmount: calculated.netAmount,
          employerContributionsAmount: calculated.employerContributionsAmount,
          ctcAmount: calculated.ctcAmount,
          grossUsd: calculated.grossUsd,
          deductionsUsd: calculated.deductionsUsd,
          netUsd: calculated.netUsd,
          employerContributionsUsd: calculated.employerContributionsUsd,
          ctcUsd: calculated.ctcUsd,
          components: calculated.components,
          reason: null,
        };
      } catch (error) {
        if (
          error instanceof PayrollError &&
          (error.code === "DEDUCTIONS_EXCEED_GROSS" || error.code === "INVALID_UNPAID_LEAVE_DAYS")
        ) {
          lastUnavailableReason = error.code;
          continue;
        }
        throw error;
      }
    }

    return {
      availability: "UNAVAILABLE",
      source: null,
      payrollRecordId: null,
      payrollStatus: null,
      periodYear: lastCandidatePeriod?.year ?? null,
      periodMonth: lastCandidatePeriod?.month ?? null,
      paydayDate: null,
      paydayWindowStart: null,
      paydayWindowEnd: null,
      eligibleDays: null,
      unpaidLeaveDays: null,
      paidDays: null,
      calendarDaysInMonth: null,
      currencyCode: null,
      appliedFxRate: null,
      grossAmount: null,
      deductionsAmount: null,
      netAmount: null,
      employerContributionsAmount: null,
      ctcAmount: null,
      grossUsd: null,
      deductionsUsd: null,
      netUsd: null,
      employerContributionsUsd: null,
      ctcUsd: null,
      components: [],
      reason: lastUnavailableReason,
    };
  }

  private toScheduledNextSalary(record: PayrollRecord): EmployeeNextSalary {
    return {
      availability: "SCHEDULED",
      source: "PAYROLL_RECORD",
      payrollRecordId: record.id,
      payrollStatus: record.status,
      periodYear: record.periodYear,
      periodMonth: record.periodMonth,
      paydayDate: record.paydayDate,
      paydayWindowStart: null,
      paydayWindowEnd: null,
      eligibleDays: record.eligibleDays,
      unpaidLeaveDays: record.unpaidLeaveDays,
      paidDays: record.paidDays,
      calendarDaysInMonth: record.calendarDaysInMonth,
      currencyCode: record.currencyCode,
      appliedFxRate: record.appliedFxRate,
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
      components: record.components,
      reason: null,
    };
  }

  private buildCandidateMonths(
    todayIso: string,
    employmentPeriods: Array<{ startDate: string; endDate: string | null }>,
  ): Array<{ year: number; month: number }> {
    const todayYear = Number(todayIso.slice(0, 4));
    const todayMonth = Number(todayIso.slice(5, 7));
    const prev = todayMonth === 1 ? { year: todayYear - 1, month: 12 } : { year: todayYear, month: todayMonth - 1 };
    const curr = { year: todayYear, month: todayMonth };
    const candidates: Array<{ year: number; month: number }> = [prev, curr];

    const latestPeriod = employmentPeriods[employmentPeriods.length - 1];
    if (latestPeriod) {
      const startYear = Number(latestPeriod.startDate.slice(0, 4));
      const startMonth = Number(latestPeriod.startDate.slice(5, 7));
      if (startYear > curr.year || (startYear === curr.year && startMonth > curr.month)) {
        candidates.push({ year: startYear, month: startMonth });
      }
    }
    return candidates;
  }

  private prepareDraft(params: {
    context: PayrollEligibleEmployeeContext;
    periodYear: number;
    periodMonth: number;
    periodStart: string;
    periodEnd: string;
    calendarDaysInMonth: number;
    paydayDay: number;
    paydayDate: string;
    calculatedAt: Date;
    ratesByCurrency: Map<string, { id: string; ratePerUsd: string }>;
  }): { type: "skipped"; skipped: PayrollRunSkippedEntry } | { type: "draft"; data: SavePayrollRecordData } {
    const { context, periodYear, periodMonth, periodStart, periodEnd, calendarDaysInMonth } = params;
    if (!context.employmentPeriod) {
      return {
        type: "skipped",
        skipped: {
          employeeId: context.employee.id,
          employeeCode: context.employee.employeeCode,
          employeeName: context.employee.fullName,
          reason: "NO_ELIGIBLE_DAYS",
          detail: `Employee has no employment period overlapping ${periodStart} to ${periodEnd}.`,
        },
      };
    }

    const eligibleDays = calculateEligibleDays(
      periodStart,
      periodEnd,
      context.employmentPeriod.startDate,
      context.employmentPeriod.endDate,
    );
    if (eligibleDays <= 0) {
      return {
        type: "skipped",
        skipped: {
          employeeId: context.employee.id,
          employeeCode: context.employee.employeeCode,
          employeeName: context.employee.fullName,
          reason: "NO_ELIGIBLE_DAYS",
          detail: `Employee has 0 eligible days in ${periodStart} to ${periodEnd}.`,
        },
      };
    }

    if (!context.salaryStructure) {
      return {
        type: "skipped",
        skipped: {
          employeeId: context.employee.id,
          employeeCode: context.employee.employeeCode,
          employeeName: context.employee.fullName,
          reason: "NO_ACTIVE_SALARY_STRUCTURE",
          detail: `No active salary structure found for period ${periodStart} to ${periodEnd}.`,
        },
      };
    }

    const applicableFxRate =
      context.salaryStructure.currencyCode === "USD"
        ? { id: null, ratePerUsd: "1" }
        : (params.ratesByCurrency.get(context.salaryStructure.currencyCode) ?? null);

    let calculated;
    try {
      calculated = calculateMonthlyPayroll({
        periodYear,
        periodMonth,
        currencyCode: context.salaryStructure.currencyCode,
        currencyPrecision: context.salaryStructure.currencyPrecision,
        eligibleDays,
        unpaidLeaveDays: context.unpaidLeaveDays ?? "0",
        calendarDaysInMonth,
        components: context.salaryStructure.components,
        applicableFxRate,
      });
    } catch (error) {
      if (
        error instanceof PayrollError &&
        (error.code === "DEDUCTIONS_EXCEED_GROSS" || error.code === "INVALID_UNPAID_LEAVE_DAYS")
      ) {
        return {
          type: "skipped",
          skipped: {
            employeeId: context.employee.id,
            employeeCode: context.employee.employeeCode,
            employeeName: context.employee.fullName,
            reason: error.code,
            detail: error.message,
          },
        };
      }
      throw error;
    }

    return { type: "draft", data: {
      employeeId: context.employee.id,
      employmentPeriodId: context.employmentPeriod.id,
      salaryStructureId: context.salaryStructure.id,
      fxRateId: calculated.fxRateId,
      periodYear,
      periodMonth,
      paydayDay: params.paydayDay,
      paydayDate: params.paydayDate,
      employeeCodeSnapshot: context.employee.employeeCode,
      employeeNameSnapshot: context.employee.fullName,
      countrySnapshot: context.employee.country,
      departmentSnapshot: context.employee.department,
      jobTitleSnapshot: context.employee.jobTitle,
      employmentTypeSnapshot: context.employee.employmentType,
      eligibleDays: calculated.eligibleDays,
      unpaidLeaveDays: calculated.unpaidLeaveDays,
      paidDays: calculated.paidDays,
      calendarDaysInMonth: calculated.calendarDaysInMonth,
      currencyCode: calculated.currencyCode,
      appliedFxRate: calculated.appliedFxRate,
      grossAmount: calculated.grossAmount,
      deductionsAmount: calculated.deductionsAmount,
      netAmount: calculated.netAmount,
      employerContributionsAmount: calculated.employerContributionsAmount,
      ctcAmount: calculated.ctcAmount,
      grossUsd: calculated.grossUsd,
      deductionsUsd: calculated.deductionsUsd,
      netUsd: calculated.netUsd,
      employerContributionsUsd: calculated.employerContributionsUsd,
      ctcUsd: calculated.ctcUsd,
      calculatedAt: params.calculatedAt,
      components: calculated.components,
    } };
  }
}
