import {
  calculateEligibleDays,
  computePaydayDate,
  getPeriodBounds,
} from "../domain/payroll-calendar.js";
import { calculateMonthlyPayroll } from "../domain/payroll-calculator.js";
import { PayrollError } from "../domain/payroll.errors.js";
import type {
  PayrollEligibleEmployeeContext,
  PayrollRepository,
} from "../domain/payroll.repository.js";
import type {
  BulkFinalizePayrollInput,
  BulkFinalizePayrollResult,
  GeneratePayrollInput,
  GeneratePayrollResult,
  ListPayrollQuery,
  ListPayrollResult,
  PayrollRecord,
  PayrollRecordSummary,
  SkippedPayrollEmployee,
} from "../domain/payroll.types.js";

export class PayrollService {
  constructor(
    private readonly repository: PayrollRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async generate(input: GeneratePayrollInput): Promise<GeneratePayrollResult> {
    const { periodStart, periodEnd, calendarDaysInMonth } = getPeriodBounds(
      input.periodYear,
      input.periodMonth,
    );
    const paydayDate = computePaydayDate(input.periodYear, input.periodMonth, input.paydayDay);

    const contexts = await this.repository.findEligibleContextsForPeriod(
      periodStart,
      periodEnd,
      input.employeeIds,
    );

    const currencyCodes = Array.from(
      new Set(
        contexts
          .map((context) => context.salaryStructure?.currencyCode)
          .filter((code): code is string => Boolean(code)),
      ),
    );
    const ratesByCurrency = await this.repository.findApplicableRatesByCurrency(currencyCodes, periodEnd);

    const calculatedAt = this.now();
    const records: PayrollRecordSummary[] = [];
    const skipped: SkippedPayrollEmployee[] = [];
    let createdCount = 0;
    let recalculatedCount = 0;

    for (const context of contexts) {
      const outcome = await this.processContext({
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
      });
      if (outcome.type === "skipped") {
        skipped.push(outcome.skipped);
      } else {
        if (outcome.action === "created") {
          createdCount += 1;
        } else {
          recalculatedCount += 1;
        }
        records.push(outcome.record);
      }
    }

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
        calendarDaysInMonth,
        components: context.salaryStructure.components,
        applicableFxRate,
      });
    } catch (error) {
      if (error instanceof PayrollError && error.code === "DEDUCTIONS_EXCEED_GROSS") {
        return {
          type: "skipped",
          skipped: {
            employeeId: context.employee.id,
            employeeCode: context.employee.employeeCode,
            reason: "DEDUCTIONS_EXCEED_GROSS",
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
