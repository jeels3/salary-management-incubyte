import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { toIsoDate, toUtcDate } from "../../employees/infrastructure/prisma-employee.repository.js";
import type {
  EmployeePayrollScheduleContext,
  FinalizePayrollResult,
  PayrollContextBatch,
  PayrollEligibleEmployeeContext,
  PayrollRepository,
  SavePayrollRecordData,
  UpsertDraftResult,
} from "../domain/payroll.repository.js";
import type {
  BulkFinalizePayrollResult,
  ListPayrollQuery,
  ListPayrollResult,
  PayrollRecord,
  PayrollRecordComponent,
  PayrollRecordSummary,
} from "../domain/payroll.types.js";

type PayrollDatabaseClient = Pick<
  PrismaClient,
  | "employee"
  | "employmentPeriod"
  | "salaryStructure"
  | "fxRate"
  | "payrollRecord"
  | "payrollRecordComponent"
> & { $transaction?: PrismaClient["$transaction"] };

type PayrollSummaryRow = Prisma.PayrollRecordGetPayload<Record<string, never>>;
type PayrollFullRow = Prisma.PayrollRecordGetPayload<{
  include: { components: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } };
}>;
type PayrollComponentRow = Prisma.PayrollRecordComponentGetPayload<Record<string, never>>;

function mapComponent(row: PayrollComponentRow): PayrollRecordComponent {
  return {
    id: row.id,
    componentCode: row.componentCode,
    componentName: row.componentName,
    category: row.category,
    calculationType: row.calculationType,
    percentageBasis: row.percentageBasis,
    isProratable: row.isProratable,
    configuredValue: row.configuredValue.toString(),
    baseAmount: row.baseAmount.toString(),
    calculatedAmount: row.calculatedAmount.toString(),
    calculatedAmountUsd: row.calculatedAmountUsd ? row.calculatedAmountUsd.toString() : null,
    sortOrder: row.sortOrder,
  };
}

function mapSummary(row: PayrollSummaryRow): PayrollRecordSummary {
  return {
    id: row.id,
    employeeId: row.employeeId,
    employmentPeriodId: row.employmentPeriodId,
    salaryStructureId: row.salaryStructureId,
    fxRateId: row.fxRateId,
    periodYear: row.periodYear,
    periodMonth: row.periodMonth,
    paydayDay: row.paydayDay,
    paydayDate: toIsoDate(row.paydayDate),
    status: row.status,
    employeeCodeSnapshot: row.employeeCodeSnapshot,
    employeeNameSnapshot: row.employeeNameSnapshot,
    countrySnapshot: row.countrySnapshot,
    departmentSnapshot: row.departmentSnapshot,
    jobTitleSnapshot: row.jobTitleSnapshot,
    employmentTypeSnapshot: row.employmentTypeSnapshot,
    eligibleDays: row.eligibleDays,
    calendarDaysInMonth: row.calendarDaysInMonth,
    currencyCode: row.currencyCode,
    appliedFxRate: row.appliedFxRate ? row.appliedFxRate.toString() : null,
    grossAmount: row.grossAmount.toString(),
    deductionsAmount: row.deductionsAmount.toString(),
    netAmount: row.netAmount.toString(),
    employerContributionsAmount: row.employerContributionsAmount.toString(),
    ctcAmount: row.ctcAmount.toString(),
    grossUsd: row.grossUsd ? row.grossUsd.toString() : null,
    deductionsUsd: row.deductionsUsd ? row.deductionsUsd.toString() : null,
    netUsd: row.netUsd ? row.netUsd.toString() : null,
    employerContributionsUsd: row.employerContributionsUsd ? row.employerContributionsUsd.toString() : null,
    ctcUsd: row.ctcUsd ? row.ctcUsd.toString() : null,
    calculatedAt: row.calculatedAt.toISOString(),
    finalizedAt: row.finalizedAt ? row.finalizedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapFull(row: PayrollFullRow): PayrollRecord {
  return {
    ...mapSummary(row),
    components: row.components.map(mapComponent),
  };
}

export class PrismaPayrollRepository implements PayrollRepository {
  private pendingTransactionWork: Promise<void> = Promise.resolve();

  constructor(private readonly database: PayrollDatabaseClient) {}

  private async runInTransaction<T>(fn: (db: PayrollDatabaseClient) => Promise<T>): Promise<T> {
    const execute = () => typeof this.database.$transaction === "function"
      ? this.database.$transaction((tx) => fn(tx))
      : fn(this.database);
    if ("$connect" in this.database) { return execute(); }
    const work = this.pendingTransactionWork.then(execute);
    this.pendingTransactionWork = work.then(() => undefined, () => undefined);
    return work;
  }

  async findEligibleContextsForPeriod(
    periodStart: string,
    periodEnd: string,
    batch: PayrollContextBatch,
  ): Promise<PayrollEligibleEmployeeContext[]> {
    const startUtc = toUtcDate(periodStart);
    const endUtc = toUtcDate(periodEnd);

    const employees = await this.database.employee.findMany({
      where: {
        id: {
          ...(batch.employeeIds ? { in: batch.employeeIds } : {}),
          ...(batch.afterEmployeeId ? { gt: batch.afterEmployeeId } : {}),
        },
        ...(!batch.employeeIds ? {
          employmentPeriods: {
            some: {
              startDate: { lte: endUtc },
              OR: [{ endDate: null }, { endDate: { gte: startUtc } }],
            },
          },
        } : {}),
      },
      orderBy: [{ id: "asc" }],
      take: batch.limit,
      include: {
        employmentPeriods: {
          where: {
            startDate: { lte: endUtc },
            OR: [{ endDate: null }, { endDate: { gte: startUtc } }],
          },
          orderBy: [{ startDate: "desc" }],
          take: 1,
        },
        salaryStructures: {
          where: {
            status: "ACTIVE",
            effectiveFrom: { lte: endUtc },
            OR: [{ effectiveTo: null }, { effectiveTo: { gte: startUtc } }],
          },
          orderBy: [{ effectiveFrom: "desc" }],
          include: {
            currency: { select: { decimalPrecision: true } },
            components: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
          },
        },
      },
    });

    return employees.map((employee) => {
      const period = employee.employmentPeriods[0] ?? null;
      const structure = period
        ? employee.salaryStructures.find((s) => s.employmentPeriodId === period.id) ?? null
        : null;

      return {
        employee: {
          id: employee.id,
          employeeCode: employee.employeeCode,
          fullName: employee.fullName,
          country: employee.country,
          department: employee.department,
          jobTitle: employee.jobTitle,
          employmentType: employee.employmentType,
        },
        employmentPeriod: period
          ? {
              id: period.id,
              startDate: toIsoDate(period.startDate),
              endDate: period.endDate ? toIsoDate(period.endDate) : null,
            }
          : null,
        salaryStructure: structure
          ? {
              id: structure.id,
              currencyCode: structure.currencyCode,
              currencyPrecision: structure.currency.decimalPrecision,
              components: structure.components.map((component) => ({
                code: component.componentCode,
                name: component.componentName,
                category: component.category,
                calculationType: component.calculationType,
                percentageBasis: component.percentageBasis,
                isProratable: component.isProratable,
                value: component.value.toString(),
                sortOrder: component.sortOrder,
              })),
            }
          : null,
      };
    });
  }

  async findContextByEmployeeAndPeriod(
    employeeId: string,
    periodStart: string,
    periodEnd: string,
  ): Promise<PayrollEligibleEmployeeContext | null> {
    const contexts = await this.findEligibleContextsForPeriod(periodStart, periodEnd, {
      employeeIds: [employeeId], limit: 1,
    });
    return contexts[0] ?? null;
  }

  async findApplicableRatesByCurrency(
    currencyCodes: string[],
    periodEnd: string,
  ): Promise<Map<string, { id: string; ratePerUsd: string }>> {
    const nonUsdCodes = currencyCodes.filter((code) => code !== "USD");
    const result = new Map<string, { id: string; ratePerUsd: string }>();
    if (nonUsdCodes.length === 0) {
      return result;
    }

    const endUtc = toUtcDate(periodEnd);
    const rates = await this.database.fxRate.findMany({
      where: {
        currencyCode: { in: nonUsdCodes },
        effectiveDate: { lte: endUtc },
      },
      orderBy: [{ currencyCode: "asc" }, { effectiveDate: "desc" }, { createdAt: "desc" }],
    });

    for (const rate of rates) {
      if (!result.has(rate.currencyCode)) {
        result.set(rate.currencyCode, {
          id: rate.id,
          ratePerUsd: rate.ratePerUsd.toString(),
        });
      }
    }
    return result;
  }

  async upsertDraftRecord(data: SavePayrollRecordData): Promise<UpsertDraftResult> {
    return this.runInTransaction(async (db) => {
      const existing = await db.payrollRecord.findUnique({
        where: {
          employeeId_periodYear_periodMonth: {
            employeeId: data.employeeId,
            periodYear: data.periodYear,
            periodMonth: data.periodMonth,
          },
        },
      });

      if (existing) {
        if (existing.status === "FINALIZED") {
          return { action: "already_finalized", record: mapSummary(existing) };
        }

        await db.payrollRecordComponent.deleteMany({
          where: { payrollRecordId: existing.id },
        });

        const updated = await db.payrollRecord.update({
          where: { id: existing.id },
          data: {
            employmentPeriodId: data.employmentPeriodId,
            salaryStructureId: data.salaryStructureId,
            fxRateId: data.fxRateId,
            paydayDay: data.paydayDay,
            paydayDate: toUtcDate(data.paydayDate),
            employeeCodeSnapshot: data.employeeCodeSnapshot,
            employeeNameSnapshot: data.employeeNameSnapshot,
            countrySnapshot: data.countrySnapshot,
            departmentSnapshot: data.departmentSnapshot,
            jobTitleSnapshot: data.jobTitleSnapshot,
            employmentTypeSnapshot: data.employmentTypeSnapshot,
            eligibleDays: data.eligibleDays,
            calendarDaysInMonth: data.calendarDaysInMonth,
            currencyCode: data.currencyCode,
            appliedFxRate: data.appliedFxRate,
            grossAmount: data.grossAmount,
            deductionsAmount: data.deductionsAmount,
            netAmount: data.netAmount,
            employerContributionsAmount: data.employerContributionsAmount,
            ctcAmount: data.ctcAmount,
            grossUsd: data.grossUsd,
            deductionsUsd: data.deductionsUsd,
            netUsd: data.netUsd,
            employerContributionsUsd: data.employerContributionsUsd,
            ctcUsd: data.ctcUsd,
            calculatedAt: data.calculatedAt,
            components: {
              create: data.components.map((component) => ({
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
              })),
            },
          },
        });

        return { action: "recalculated", record: mapSummary(updated) };
      }

      const created = await db.payrollRecord.create({
        data: {
          employeeId: data.employeeId,
          employmentPeriodId: data.employmentPeriodId,
          salaryStructureId: data.salaryStructureId,
          fxRateId: data.fxRateId,
          periodYear: data.periodYear,
          periodMonth: data.periodMonth,
          paydayDay: data.paydayDay,
          paydayDate: toUtcDate(data.paydayDate),
          status: "DRAFT",
          employeeCodeSnapshot: data.employeeCodeSnapshot,
          employeeNameSnapshot: data.employeeNameSnapshot,
          countrySnapshot: data.countrySnapshot,
          departmentSnapshot: data.departmentSnapshot,
          jobTitleSnapshot: data.jobTitleSnapshot,
          employmentTypeSnapshot: data.employmentTypeSnapshot,
          eligibleDays: data.eligibleDays,
          calendarDaysInMonth: data.calendarDaysInMonth,
          currencyCode: data.currencyCode,
          appliedFxRate: data.appliedFxRate,
          grossAmount: data.grossAmount,
          deductionsAmount: data.deductionsAmount,
          netAmount: data.netAmount,
          employerContributionsAmount: data.employerContributionsAmount,
          ctcAmount: data.ctcAmount,
          grossUsd: data.grossUsd,
          deductionsUsd: data.deductionsUsd,
          netUsd: data.netUsd,
          employerContributionsUsd: data.employerContributionsUsd,
          ctcUsd: data.ctcUsd,
          calculatedAt: data.calculatedAt,
          components: {
            create: data.components.map((component) => ({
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
            })),
          },
        },
      });

      return { action: "created", record: mapSummary(created) };
    });
  }

  async list(query: ListPayrollQuery): Promise<ListPayrollResult> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const baseWhere: Prisma.PayrollRecordWhereInput = {
      ...(query.periodYear !== undefined ? { periodYear: query.periodYear } : {}),
      ...(query.periodMonth !== undefined ? { periodMonth: query.periodMonth } : {}),
      ...(query.employeeId !== undefined ? { employeeId: query.employeeId } : {}),
      ...(query.country ? { countrySnapshot: query.country } : {}),
      ...(query.department ? { departmentSnapshot: query.department } : {}),
      ...(query.search
        ? {
            OR: [
              { employeeNameSnapshot: { contains: query.search, mode: "insensitive" } },
              { employeeCodeSnapshot: { contains: query.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const filteredWhere: Prisma.PayrollRecordWhereInput = {
      ...baseWhere,
      ...(query.status !== undefined ? { status: query.status } : {}),
    };

    const [items, total, draftCount, finalizedCount] = await Promise.all([
      this.database.payrollRecord.findMany({
        where: filteredWhere,
        orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }, { employeeCodeSnapshot: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.database.payrollRecord.count({ where: filteredWhere }),
      this.database.payrollRecord.count({ where: { ...baseWhere, status: "DRAFT" } }),
      this.database.payrollRecord.count({ where: { ...baseWhere, status: "FINALIZED" } }),
    ]);

    return {
      items: items.map(mapSummary),
      total,
      draftCount,
      finalizedCount,
      page,
      pageSize,
    };
  }

  async findById(id: string): Promise<PayrollRecord | null> {
    const row = await this.database.payrollRecord.findUnique({
      where: { id },
      include: { components: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } },
    });
    return row ? mapFull(row) : null;
  }

  async findEmployeeScheduleContext(employeeId: string): Promise<EmployeePayrollScheduleContext | null> {
    const employee = await this.database.employee.findUnique({
      where: { id: employeeId },
      include: {
        employmentPeriods: { orderBy: [{ startDate: "asc" }] },
        payrollRecords: {
          orderBy: [{ periodYear: "asc" }, { periodMonth: "asc" }],
          include: { components: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } },
        },
      },
    });
    if (!employee) {
      return null;
    }
    return {
      employeeId: employee.id,
      status: employee.status,
      employmentPeriods: employee.employmentPeriods.map((period) => ({
        id: period.id,
        startDate: toIsoDate(period.startDate),
        endDate: period.endDate ? toIsoDate(period.endDate) : null,
      })),
      records: employee.payrollRecords.map(mapFull),
    };
  }

  async updateDraftPayday(id: string, paydayDay: number, paydayDate: string): Promise<PayrollRecord | null> {
    const updated = await this.database.payrollRecord.updateMany({
      where: { id, status: "DRAFT" },
      data: { paydayDay, paydayDate: toUtcDate(paydayDate) },
    });
    if (updated.count === 0) {
      return this.findById(id);
    }
    return this.findById(id);
  }

  async finalizeById(id: string, finalizedAt: Date): Promise<FinalizePayrollResult> {
    return this.runInTransaction(async (db) => {
      const updated = await db.payrollRecord.updateMany({
        where: { id, status: "DRAFT" },
        data: { status: "FINALIZED", finalizedAt },
      });

      const current = await db.payrollRecord.findUnique({
        where: { id },
        include: { components: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } },
      });
      if (!current) {
        return { status: "not_found" };
      }
      if (updated.count === 0) {
        return { status: "already_finalized", record: mapFull(current) };
      }
      return { status: "finalized", record: mapFull(current) };
    });
  }

  async bulkFinalizeForPeriod(
    periodYear: number,
    periodMonth: number,
    finalizedAt: Date,
    employeeIds?: string[],
  ): Promise<BulkFinalizePayrollResult> {
    return this.runInTransaction(async (db) => {
      const whereBase: Prisma.PayrollRecordWhereInput = {
        periodYear,
        periodMonth,
        ...(employeeIds ? { employeeId: { in: employeeIds } } : {}),
      };

      const alreadyFinalizedCount = await db.payrollRecord.count({
        where: { ...whereBase, status: "FINALIZED" },
      });
      const updated = await db.payrollRecord.updateMany({
        where: { ...whereBase, status: "DRAFT" },
        data: { status: "FINALIZED", finalizedAt },
      });

      const rows = await db.payrollRecord.findMany({
        where: whereBase,
        orderBy: [{ employeeCodeSnapshot: "asc" }],
      });

      return {
        periodYear,
        periodMonth,
        finalizedCount: updated.count,
        alreadyFinalizedCount,
        records: rows.map(mapSummary),
      };
    });
  }
}
