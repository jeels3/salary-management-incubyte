import { randomUUID } from "node:crypto";
import type { PayrollService } from "../../src/payroll/application/payroll.service.js";
import type {
  EmployeePayrollScheduleContext,
  FinalizePayrollResult,
  PayrollContextBatch,
  PayrollEligibleEmployeeContext,
  PayrollRepository,
  SavePayrollRecordData,
  UpsertDraftResult,
} from "../../src/payroll/domain/payroll.repository.js";
import type {
  BulkFinalizePayrollResult,
  ListPayrollQuery,
  ListPayrollResult,
  PayrollRecord,
  PayrollRecordSummary,
} from "../../src/payroll/domain/payroll.types.js";

export class InMemoryPayrollRepository implements PayrollRepository {
  readonly contexts: PayrollEligibleEmployeeContext[] = [];
  readonly rates = new Map<string, Array<{ id: string; effectiveDate: string; ratePerUsd: string }>>();
  readonly records: PayrollRecord[] = [];

  async findEligibleContextsForPeriod(
    _periodStart: string,
    _periodEnd: string,
    batch: PayrollContextBatch,
  ): Promise<PayrollEligibleEmployeeContext[]> {
    return this.contexts
      .filter((context) => !batch.employeeIds || batch.employeeIds.includes(context.employee.id))
      .filter((context) => !batch.afterEmployeeId || context.employee.id > batch.afterEmployeeId)
      .slice()
      .sort((left, right) => left.employee.id.localeCompare(right.employee.id))
      .slice(0, batch.limit);
  }

  async findContextByEmployeeAndPeriod(
    employeeId: string,
    _periodStart: string,
    _periodEnd: string,
  ): Promise<PayrollEligibleEmployeeContext | null> {
    return this.contexts.find((context) => context.employee.id === employeeId) ?? null;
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

  private toSummary(record: PayrollRecord): PayrollRecordSummary {
    const { components: _ignored, ...summary } = record;
    return summary;
  }
}

export type TestPayrollSetup = {
  repository: InMemoryPayrollRepository;
  service: PayrollService;
};
