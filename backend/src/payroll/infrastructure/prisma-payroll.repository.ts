import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { toIsoDate, toUtcDate } from "../../employees/infrastructure/prisma-employee.repository.js";
import {
  formatHalfDayUnits,
  parseUnpaidLeaveHalfDayUnits,
} from "../domain/payroll-calendar.js";
import { buildPayrollUpsert } from "./payroll-upsert.js";
import type {
  BulkDraftBatchOutcome,
  BulkDraftResult,
  EmployeePayrollScheduleContext,
  FinalizedPayrollEmployee,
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
  ListUnpaidLeaveEntriesQuery,
  ListUnpaidLeaveEntriesResult,
  ListUnpaidLeaveQuery,
  ListUnpaidLeaveResult,
  PayrollRecord,
  PayrollRecordComponent,
  PayrollRecordSummary,
  UnpaidLeaveEntry,
  UnpaidLeaveRecord,
} from "../domain/payroll.types.js";

type PayrollDatabaseClient = Pick<
  PrismaClient,
  | "$queryRaw"
  | "employee"
  | "employmentPeriod"
  | "salaryStructure"
  | "fxRate"
  | "payrollRecord"
  | "payrollRecordComponent"
  | "unpaidLeaveRecord"
  | "unpaidLeaveEntry"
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
    unpaidLeaveDays: formatHalfDayUnits(parseUnpaidLeaveHalfDayUnits(row.unpaidLeaveDays.toString())),
    paidDays: formatHalfDayUnits(parseUnpaidLeaveHalfDayUnits(row.paidDays.toString())),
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
      ? this.database.$transaction((tx) => fn(tx), { maxWait: 30_000, timeout: 60_000 })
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
    const periodYear = Number(periodStart.slice(0, 4));
    const periodMonth = Number(periodStart.slice(5, 7));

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
        unpaidLeaveRecords: {
          where: { periodYear, periodMonth },
          take: 1,
        },
      },
    });

    return employees.map((employee) => {
      const period = employee.employmentPeriods[0] ?? null;
      const structure = period
        ? employee.salaryStructures.find((s) => s.employmentPeriodId === period.id) ?? null
        : null;
      const unpaidLeave = employee.unpaidLeaveRecords[0] ?? null;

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
        unpaidLeaveDays: unpaidLeave
          ? formatHalfDayUnits(parseUnpaidLeaveHalfDayUnits(unpaidLeave.unpaidDays.toString()))
          : "0",
      };
    });
  }

  async findEligibleEmployeeIdsForPeriod(
    periodStart: string,
    periodEnd: string,
    batch: PayrollContextBatch,
  ): Promise<string[]> {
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
      select: { id: true },
    });

    return employees.map((employee) => employee.id);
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

  private async queryLatestRates(
    where: Prisma.FxRateWhereInput,
  ): Promise<Map<string, { id: string; ratePerUsd: string }>> {
    const rates = await this.database.fxRate.findMany({
      where,
      orderBy: [{ currencyCode: "asc" }, { effectiveDate: "desc" }, { createdAt: "desc" }],
      distinct: ["currencyCode"],
    });

    const result = new Map<string, { id: string; ratePerUsd: string }>();
    for (const rate of rates) {
      result.set(rate.currencyCode, {
        id: rate.id,
        ratePerUsd: rate.ratePerUsd.toString(),
      });
    }
    return result;
  }

  async findApplicableRatesByCurrency(
    currencyCodes: string[],
    periodEnd: string,
  ): Promise<Map<string, { id: string; ratePerUsd: string }>> {
    const nonUsdCodes = currencyCodes.filter((code) => code !== "USD");
    if (nonUsdCodes.length === 0) {
      return new Map();
    }

    return this.queryLatestRates({
      currencyCode: { in: nonUsdCodes },
      effectiveDate: { lte: toUtcDate(periodEnd) },
    });
  }

  async findAllApplicableRates(
    periodEnd: string,
  ): Promise<Map<string, { id: string; ratePerUsd: string }>> {
    return this.queryLatestRates({
      currencyCode: { not: "USD" },
      effectiveDate: { lte: toUtcDate(periodEnd) },
    });
  }

  async findFinalizedEmployeesForPeriod(
    periodYear: number,
    periodMonth: number,
    employeeIds?: string[],
  ): Promise<FinalizedPayrollEmployee[]> {
    const rows = await this.database.payrollRecord.findMany({
      where: {
        periodYear,
        periodMonth,
        status: "FINALIZED",
        ...(employeeIds ? { employeeId: { in: employeeIds } } : {}),
      },
      select: {
        employeeId: true,
        employeeCodeSnapshot: true,
        employeeNameSnapshot: true,
      },
    });
    return rows.map((row) => ({
      employeeId: row.employeeId,
      employeeCode: row.employeeCodeSnapshot,
      employeeName: row.employeeNameSnapshot,
    }));
  }

  private async executeDraftUpsert(
    db: PayrollDatabaseClient,
    records: readonly SavePayrollRecordData[],
  ) {
    const { statement, proposedIds } = buildPayrollUpsert(records);
    const written = await db.$queryRaw<Array<{
      id: string; employeeId: string; periodYear: number; periodMonth: number;
    }>>(statement);
    const payrollKey = ({ employeeId, periodYear, periodMonth }: {
      employeeId: string; periodYear: number; periodMonth: number;
    }) => `${employeeId}:${periodYear}:${periodMonth}`;
    const idsByKey = new Map(written.map((row) => [payrollKey(row), row.id]));
    const ids = written.map((row) => row.id);
    const existingIds = ids.filter((id) => !proposedIds.has(id));

    if (existingIds.length > 0) {
      await db.payrollRecordComponent.deleteMany({ where: { payrollRecordId: { in: existingIds } } });
    }
    if (ids.length > 0) {
      const components = records.flatMap((record) => {
        const payrollRecordId = idsByKey.get(payrollKey(record));
        return payrollRecordId ? record.components.map((component) => ({
          ...component, payrollRecordId,
        })) : [];
      });
      if (components.length > 0) {
        await db.payrollRecordComponent.createMany({ data: components });
      }
    }

    return { proposedIds, payrollKey, idsByKey, ids };
  }

  async upsertDraftRecords(records: readonly SavePayrollRecordData[]): Promise<BulkDraftResult[]> {
    if (records.length === 0) { return []; }

    return this.runInTransaction(async (db) => {
      const { proposedIds, payrollKey, ids } = await this.executeDraftUpsert(db, records);
      const saved = ids.length > 0 ? await db.payrollRecord.findMany({ where: { id: { in: ids } } }) : [];
      const summariesByKey = new Map(saved.map((row) => [payrollKey(row), mapSummary(row)]));
      return records.map((record) => {
        const summary = summariesByKey.get(payrollKey(record));
        if (!summary) {
          return {
            action: "already_finalized",
            employeeId: record.employeeId,
            employeeCode: record.employeeCodeSnapshot,
            employeeName: record.employeeNameSnapshot,
          };
        }
        return { action: proposedIds.has(summary.id) ? "created" : "recalculated", record: summary };
      });
    });
  }

  async upsertDraftBatch(records: readonly SavePayrollRecordData[]): Promise<BulkDraftBatchOutcome> {
    if (records.length === 0) {
      return { createdCount: 0, recalculatedCount: 0, alreadyFinalized: [] };
    }

    return this.runInTransaction(async (db) => {
      const { proposedIds, payrollKey, idsByKey } = await this.executeDraftUpsert(db, records);
      let createdCount = 0;
      let recalculatedCount = 0;
      const alreadyFinalized: BulkDraftBatchOutcome["alreadyFinalized"] = [];

      for (const record of records) {
        const id = idsByKey.get(payrollKey(record));
        if (!id) {
          alreadyFinalized.push({
            employeeId: record.employeeId,
            employeeCode: record.employeeCodeSnapshot,
            employeeName: record.employeeNameSnapshot,
          });
        } else if (proposedIds.has(id)) {
          createdCount += 1;
        } else {
          recalculatedCount += 1;
        }
      }

      return { createdCount, recalculatedCount, alreadyFinalized };
    });
  }

  async upsertDraftRecord(data: SavePayrollRecordData): Promise<UpsertDraftResult> {
    const [result] = await this.upsertDraftRecords([data]);
    if (result && result.action !== "already_finalized") { return result; }

    const finalized = await this.database.payrollRecord.findUniqueOrThrow({
      where: {
        employeeId_periodYear_periodMonth: {
          employeeId: data.employeeId,
          periodYear: data.periodYear,
          periodMonth: data.periodMonth,
        },
      },
    });
    return { action: "already_finalized", record: mapSummary(finalized) };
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

  async employeeExists(employeeId: string): Promise<boolean> {
    const row = await this.database.employee.findUnique({
      where: { id: employeeId },
      select: { id: true },
    });
    return row !== null;
  }

  async findRecordByEmployeeAndPeriod(
    employeeId: string,
    periodYear: number,
    periodMonth: number,
  ): Promise<PayrollRecord | null> {
    const row = await this.database.payrollRecord.findUnique({
      where: {
        employeeId_periodYear_periodMonth: {
          employeeId,
          periodYear,
          periodMonth,
        },
      },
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

  async upsertUnpaidLeave(data: {
    employeeId: string;
    periodYear: number;
    periodMonth: number;
    unpaidDays: string;
    reason: string | null;
  }): Promise<UnpaidLeaveRecord> {
    const row = await this.database.unpaidLeaveRecord.upsert({
      where: {
        employeeId_periodYear_periodMonth: {
          employeeId: data.employeeId,
          periodYear: data.periodYear,
          periodMonth: data.periodMonth,
        },
      },
      create: {
        employeeId: data.employeeId,
        periodYear: data.periodYear,
        periodMonth: data.periodMonth,
        unpaidDays: data.unpaidDays,
        reason: data.reason,
      },
      update: {
        unpaidDays: data.unpaidDays,
        reason: data.reason,
      },
      include: {
        employee: { select: { employeeCode: true, fullName: true } },
      },
    });
    return {
      id: row.id,
      employeeId: row.employeeId,
      employeeCode: row.employee.employeeCode,
      employeeName: row.employee.fullName,
      periodYear: row.periodYear,
      periodMonth: row.periodMonth,
      unpaidDays: formatHalfDayUnits(parseUnpaidLeaveHalfDayUnits(row.unpaidDays.toString())),
      reason: row.reason,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async deleteUnpaidLeave(employeeId: string, periodYear: number, periodMonth: number): Promise<boolean> {
    const result = await this.database.unpaidLeaveRecord.deleteMany({
      where: { employeeId, periodYear, periodMonth },
    });
    return result.count > 0;
  }

  async listUnpaidLeaves(query: ListUnpaidLeaveQuery): Promise<ListUnpaidLeaveResult> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const where: Prisma.UnpaidLeaveRecordWhereInput = {
      ...(query.periodYear !== undefined ? { periodYear: query.periodYear } : {}),
      ...(query.periodMonth !== undefined ? { periodMonth: query.periodMonth } : {}),
      ...(query.employeeId !== undefined ? { employeeId: query.employeeId } : {}),
      ...(query.search
        ? {
            employee: {
              OR: [
                { fullName: { contains: query.search, mode: "insensitive" } },
                { employeeCode: { contains: query.search, mode: "insensitive" } },
              ],
            },
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.database.unpaidLeaveRecord.findMany({
        where,
        orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }, { employee: { employeeCode: "asc" } }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          employee: { select: { employeeCode: true, fullName: true } },
        },
      }),
      this.database.unpaidLeaveRecord.count({ where }),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        employeeId: row.employeeId,
        employeeCode: row.employee.employeeCode,
        employeeName: row.employee.fullName,
        periodYear: row.periodYear,
        periodMonth: row.periodMonth,
        unpaidDays: formatHalfDayUnits(parseUnpaidLeaveHalfDayUnits(row.unpaidDays.toString())),
        reason: row.reason,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      total,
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
    return this.runInTransaction(async (db) => {
      const saved: UnpaidLeaveEntry[] = [];
      const affectedMonths = new Map<string, { periodYear: number; periodMonth: number }>();

      for (const entry of data.entries) {
        affectedMonths.set(`${entry.periodYear}-${entry.periodMonth}`, {
          periodYear: entry.periodYear,
          periodMonth: entry.periodMonth,
        });
        const leaveDateUtc = toUtcDate(entry.leaveDate);
        const row = await db.unpaidLeaveEntry.upsert({
          where: {
            employeeId_leaveDate: {
              employeeId: data.employeeId,
              leaveDate: leaveDateUtc,
            },
          },
          create: {
            employeeId: data.employeeId,
            leaveDate: leaveDateUtc,
            periodYear: entry.periodYear,
            periodMonth: entry.periodMonth,
            leavePortion: entry.leavePortion,
            reason: entry.reason,
          },
          update: {
            leavePortion: entry.leavePortion,
            reason: entry.reason,
          },
          include: {
            employee: { select: { employeeCode: true, fullName: true } },
          },
        });
        saved.push({
          id: row.id,
          employeeId: row.employeeId,
          employeeCode: row.employee.employeeCode,
          employeeName: row.employee.fullName,
          leaveDate: toIsoDate(row.leaveDate),
          periodYear: row.periodYear,
          periodMonth: row.periodMonth,
          leavePortion: formatHalfDayUnits(parseUnpaidLeaveHalfDayUnits(row.leavePortion.toString())),
          reason: row.reason,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        });
      }

      for (const month of affectedMonths.values()) {
        await this.syncMonthSummary(db, data.employeeId, month.periodYear, month.periodMonth);
      }

      return saved;
    });
  }

  async deleteUnpaidLeaveEntryAndSyncMonth(
    employeeId: string,
    leaveDate: string,
    periodYear: number,
    periodMonth: number,
  ): Promise<boolean> {
    return this.runInTransaction(async (db) => {
      const result = await db.unpaidLeaveEntry.deleteMany({
        where: { employeeId, leaveDate: toUtcDate(leaveDate) },
      });
      if (result.count === 0) {
        return false;
      }
      await this.syncMonthSummary(db, employeeId, periodYear, periodMonth);
      return true;
    });
  }

  async listUnpaidLeaveEntries(query: ListUnpaidLeaveEntriesQuery): Promise<ListUnpaidLeaveEntriesResult> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const where: Prisma.UnpaidLeaveEntryWhereInput = {
      ...(query.periodYear !== undefined ? { periodYear: query.periodYear } : {}),
      ...(query.periodMonth !== undefined ? { periodMonth: query.periodMonth } : {}),
      ...(query.employeeId !== undefined ? { employeeId: query.employeeId } : {}),
      ...(query.search
        ? {
            employee: {
              OR: [
                { fullName: { contains: query.search, mode: "insensitive" } },
                { employeeCode: { contains: query.search, mode: "insensitive" } },
              ],
            },
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.database.unpaidLeaveEntry.findMany({
        where,
        orderBy: [{ leaveDate: "asc" }, { employee: { employeeCode: "asc" } }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          employee: { select: { employeeCode: true, fullName: true } },
        },
      }),
      this.database.unpaidLeaveEntry.count({ where }),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        employeeId: row.employeeId,
        employeeCode: row.employee.employeeCode,
        employeeName: row.employee.fullName,
        leaveDate: toIsoDate(row.leaveDate),
        periodYear: row.periodYear,
        periodMonth: row.periodMonth,
        leavePortion: formatHalfDayUnits(parseUnpaidLeaveHalfDayUnits(row.leavePortion.toString())),
        reason: row.reason,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      total,
      page,
      pageSize,
    };
  }

  private async syncMonthSummary(
    db: PayrollDatabaseClient,
    employeeId: string,
    periodYear: number,
    periodMonth: number,
  ): Promise<void> {
    const monthEntries = await db.unpaidLeaveEntry.findMany({
      where: { employeeId, periodYear, periodMonth },
      orderBy: [{ leaveDate: "asc" }],
    });
    const totalUnits = monthEntries.reduce(
      (sum, entry) => sum + parseUnpaidLeaveHalfDayUnits(entry.leavePortion.toString()),
      0n,
    );
    if (totalUnits === 0n) {
      await db.unpaidLeaveRecord.deleteMany({
        where: { employeeId, periodYear, periodMonth },
      });
      return;
    }
    const latestReason = monthEntries[monthEntries.length - 1]?.reason ?? null;
    await db.unpaidLeaveRecord.upsert({
      where: {
        employeeId_periodYear_periodMonth: {
          employeeId,
          periodYear,
          periodMonth,
        },
      },
      create: {
        employeeId,
        periodYear,
        periodMonth,
        unpaidDays: formatHalfDayUnits(totalUnits),
        reason: latestReason,
      },
      update: {
        unpaidDays: formatHalfDayUnits(totalUnits),
        reason: latestReason,
      },
    });
  }
}
