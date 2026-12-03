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
import type {
  PayrollEligibleEmployeeContext,
  PayrollRepository,
} from "../domain/payroll.repository.js";
import type {
  BulkFinalizePayrollInput,
  BulkFinalizePayrollResult,
  EmployeeNextSalary,
  GeneratePayrollInput,
  GeneratePayrollResult,
  ListPayrollQuery,
  ListPayrollResult,
  ListUnpaidLeaveEntriesQuery,
  ListUnpaidLeaveEntriesResult,
  ListUnpaidLeaveQuery,
  ListUnpaidLeaveResult,
  NextSalaryUnavailableReason,
  PayrollRecord,
  PayrollRecordSummary,
  RecordUnpaidLeaveDatesInput,
  SalarySlip,
  SalarySlipPdfDocument,
  SkippedPayrollEmployee,
  UnpaidLeaveEntry,
  UnpaidLeaveRecord,
  UpsertUnpaidLeaveInput,
} from "../domain/payroll.types.js";

const PAYROLL_CONTEXT_BATCH_SIZE = 200;
const PAYROLL_PROCESSING_CONCURRENCY = 5;

export class PayrollService {
  constructor(
    private readonly repository: PayrollRepository,
    private readonly now: () => Date = () => new Date(),
    private readonly pdfRenderer?: SalarySlipPdfRenderer,
  ) {}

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

      const currencyCodes = Array.from(new Set(contexts
        .map((context) => context.salaryStructure?.currencyCode)
        .filter((code): code is string => typeof code === "string" && !checkedCurrencies.has(code))));
      if (currencyCodes.length > 0) {
        const rates = await this.repository.findApplicableRatesByCurrency(currencyCodes, periodEnd);
        for (const code of currencyCodes) { checkedCurrencies.add(code); }
        for (const [code, rate] of rates) { ratesByCurrency.set(code, rate); }
      }

      for (let offset = 0; offset < contexts.length; offset += PAYROLL_PROCESSING_CONCURRENCY) {
        const outcomes = await Promise.allSettled(contexts
          .slice(offset, offset + PAYROLL_PROCESSING_CONCURRENCY)
          .map((context) => this.processContext({
            context,
            periodYear: input.periodYear,
            periodMonth: input.periodMonth,
            periodStart,
            periodEnd,
            calendarDaysInMonth,
            paydayDay: input.paydayDay,
            paydayDate,
            calculatedAt,
            ratesByCurrency,
          })));
        for (const result of outcomes) {
          if (result.status === "rejected") { throw result.reason; }
          const outcome = result.value;
          if (outcome.type === "skipped") {
            skipped.push(outcome.skipped);
          } else {
            if (outcome.action === "created") { createdCount += 1; }
            else { recalculatedCount += 1; }
            records.push(outcome.record);
          }
        }
      }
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

  private async processContext(params: {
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
  }): Promise<
    | { type: "skipped"; skipped: SkippedPayrollEmployee }
    | { type: "saved"; action: "created" | "recalculated"; record: PayrollRecordSummary }
  > {
    const { context, periodYear, periodMonth, periodStart, periodEnd, calendarDaysInMonth } = params;
    if (!context.employmentPeriod) {
      return {
        type: "skipped",
        skipped: {
          employeeId: context.employee.id,
          employeeCode: context.employee.employeeCode,
          reason: "NO_ELIGIBLE_DAYS",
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
          reason: "NO_ELIGIBLE_DAYS",
        },
      };
    }

    if (!context.salaryStructure) {
      return {
        type: "skipped",
        skipped: {
          employeeId: context.employee.id,
          employeeCode: context.employee.employeeCode,
          reason: "NO_ACTIVE_SALARY_STRUCTURE",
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
            reason: error.code,
          },
        };
      }
      throw error;
    }

    const saved = await this.repository.upsertDraftRecord({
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
    });

    if (saved.action === "already_finalized") {
      return {
        type: "skipped",
        skipped: {
          employeeId: context.employee.id,
          employeeCode: context.employee.employeeCode,
          reason: "ALREADY_FINALIZED",
        },
      };
    }

    return { type: "saved", action: saved.action, record: saved.record };
  }
}
