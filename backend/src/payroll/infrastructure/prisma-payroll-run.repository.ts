import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { toIsoDate, toUtcDate } from "../../employees/infrastructure/prisma-employee.repository.js";
import type {
  CreatePayrollRunData,
  PayrollRunRepository,
  RecordPayrollBatchOutcomeData,
} from "../domain/payroll.repository.js";
import type {
  ListPayrollRunsQuery,
  ListPayrollRunsResult,
  PayrollRun,
  PayrollRunSkippedEntry,
  PayrollRunStatus,
} from "../domain/payroll.types.js";

type PayrollRunDatabaseClient = Pick<PrismaClient, "$queryRaw" | "payrollRecord" | "payrollRun">;

type PayrollRunRow = Prisma.PayrollRunGetPayload<Record<string, never>>;

function parseSkippedEntries(value: Prisma.JsonValue): PayrollRunSkippedEntry[] {
  if (!Array.isArray(value)) { return []; }
  return value as unknown as PayrollRunSkippedEntry[];
}

function parseRequestedIds(value: Prisma.JsonValue | null): string[] | null {
  if (!Array.isArray(value)) { return null; }
  return value.filter((item): item is string => typeof item === "string");
}

function mapPayrollRun(row: PayrollRunRow): PayrollRun {
  return {
    id: row.id,
    periodYear: row.periodYear,
    periodMonth: row.periodMonth,
    paydayDay: row.paydayDay,
    paydayDate: toIsoDate(row.paydayDate),
    status: row.status as PayrollRunStatus,
    requestedEmployeeIds: parseRequestedIds(row.requestedEmployeeIds),
    totalEmployees: row.totalEmployees,
    totalBatches: row.totalBatches,
    completedBatches: row.completedBatches,
    createdCount: row.createdCount,
    recalculatedCount: row.recalculatedCount,
    skippedCount: row.skippedCount,
    skipped: parseSkippedEntries(row.skipped),
    errorMessage: row.errorMessage,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class PrismaPayrollRunRepository implements PayrollRunRepository {
  constructor(private readonly database: PayrollRunDatabaseClient) {}

  async createRun(data: CreatePayrollRunData): Promise<PayrollRun> {
    const created = await this.database.payrollRun.create({
      data: {
        id: data.id,
        periodYear: data.periodYear,
        periodMonth: data.periodMonth,
        paydayDay: data.paydayDay,
        paydayDate: toUtcDate(data.paydayDate),
        status: "QUEUED",
        requestedEmployeeIds: data.requestedEmployeeIds ?? Prisma.JsonNull,
        skipped: [],
        completedBatchIndexes: [],
      },
    });
    return mapPayrollRun(created);
  }

  async findRunById(id: string): Promise<PayrollRun | null> {
    const row = await this.database.payrollRun.findUnique({ where: { id } });
    return row ? mapPayrollRun(row) : null;
  }

  async listRuns(query: ListPayrollRunsQuery): Promise<ListPayrollRunsResult> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const where: Prisma.PayrollRunWhereInput = {
      ...(query.periodYear !== undefined ? { periodYear: query.periodYear } : {}),
      ...(query.periodMonth !== undefined ? { periodMonth: query.periodMonth } : {}),
      ...(query.status !== undefined ? { status: query.status } : {}),
    };
    const [rows, total] = await Promise.all([
      this.database.payrollRun.findMany({
        where,
        orderBy: [{ createdAt: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.database.payrollRun.count({ where }),
    ]);
    return {
      items: rows.map(mapPayrollRun),
      total,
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
    const updated = await this.database.payrollRun.updateMany({
      where: { id: runId, status: { in: ["QUEUED", "RUNNING"] } },
      data: {
        status: "RUNNING",
        totalEmployees,
        totalBatches,
        skippedCount: initialSkipped.length,
        skipped: initialSkipped as unknown as Prisma.InputJsonValue,
        startedAt,
      },
    });
    if (updated.count === 0) { return this.findRunById(runId); }
    return this.findRunById(runId);
  }

  async markRunCompleted(runId: string, completedAt: Date): Promise<PayrollRun | null> {
    await this.database.payrollRun.updateMany({
      where: { id: runId, status: { in: ["QUEUED", "RUNNING"] } },
      data: { status: "COMPLETED", completedAt },
    });
    return this.findRunById(runId);
  }

  async markRunFailed(runId: string, errorMessage: string, completedAt: Date): Promise<PayrollRun | null> {
    await this.database.payrollRun.updateMany({
      where: { id: runId, status: { in: ["QUEUED", "RUNNING"] } },
      data: { status: "FAILED", errorMessage, completedAt },
    });
    return this.findRunById(runId);
  }

  async recordBatchOutcome(data: RecordPayrollBatchOutcomeData): Promise<void> {
    const skippedJson = JSON.stringify(data.skipped);
    await this.database.$queryRaw`
      UPDATE payroll_runs
      SET
        completed_batches = completed_batches + 1,
        completed_batch_indexes = completed_batch_indexes || jsonb_build_array(${data.batchIndex}::int),
        created_count = created_count + ${data.createdCount},
        recalculated_count = recalculated_count + ${data.recalculatedCount},
        skipped_count = skipped_count + ${data.skipped.length},
        skipped = skipped || ${skippedJson}::jsonb,
        status = CASE
          WHEN status = 'FAILED'::"PayrollRunStatus" THEN 'FAILED'::"PayrollRunStatus"
          WHEN total_batches > 0 AND completed_batches + 1 >= total_batches THEN 'COMPLETED'::"PayrollRunStatus"
          ELSE status
        END,
        completed_at = CASE
          WHEN status = 'FAILED'::"PayrollRunStatus" THEN completed_at
          WHEN total_batches > 0 AND completed_batches + 1 >= total_batches THEN ${data.completedAt}
          ELSE completed_at
        END,
        updated_at = ${data.completedAt}
      WHERE id = ${data.runId}::uuid
        AND NOT (completed_batch_indexes @> jsonb_build_array(${data.batchIndex}::int))
    `;
  }
}
