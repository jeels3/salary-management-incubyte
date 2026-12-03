import { describe, expect, it, vi } from "vitest";
import { PayrollService } from "../../src/payroll/application/payroll.service.js";
import type { PayrollEligibleEmployeeContext } from "../../src/payroll/domain/payroll.repository.js";
import { InMemoryPayrollRepository } from "../support/payroll.js";

function createPayrollContext(index: number): PayrollEligibleEmployeeContext {
  const suffix = String(index).padStart(12, "0");
  return {
    employee: {
      id: `11111111-1111-4111-8111-${suffix}`,
      employeeCode: `EMP-${suffix}`,
      fullName: `Synthetic Employee ${index}`,
      country: "United States",
      department: "Engineering",
      jobTitle: "Engineer",
      employmentType: "FULL_TIME",
    },
    employmentPeriod: {
      id: `22222222-2222-4222-8222-${suffix}`,
      startDate: "2026-04-01",
      endDate: null,
    },
    salaryStructure: {
      id: `33333333-3333-4333-8333-${suffix}`,
      currencyCode: "USD",
      currencyPrecision: 2,
      components: [{
        code: "BASIC", name: "Basic Salary", category: "EARNING", calculationType: "FIXED",
        percentageBasis: null, isProratable: true, value: "3000.00", sortOrder: 0,
      }],
    },
  };
}

const generationInput = { periodYear: 2026, periodMonth: 4, paydayDay: 5 };
const calculatedAt = new Date("2026-05-01T10:00:00.000Z");

describe("Payroll batch generation", () => {
  it.each([0, 200, 400])("finishes correctly for %i employees at batch boundaries", async (employeeCount) => {
    const repository = new InMemoryPayrollRepository();
    repository.contexts.push(...Array.from({ length: employeeCount }, (_, index) => createPayrollContext(index)));
    const findContexts = vi.spyOn(repository, "findEligibleContextsForPeriod");

    const result = await new PayrollService(repository, () => calculatedAt).generate(generationInput);

    expect(result.createdCount).toBe(employeeCount);
    expect(result.skippedCount).toBe(0);
    expect(findContexts).toHaveBeenCalledTimes(employeeCount / 200 + 1);
  });

  it("reuses FX lookups across batches, including missing rates, and preserves targeted skips", async () => {
    const repository = new InMemoryPayrollRepository();
    repository.contexts.push(...Array.from({ length: 205 }, (_, index) => createPayrollContext(index)));
    for (const index of [0, 200]) { repository.contexts[index]!.salaryStructure!.currencyCode = "INR"; }
    for (const index of [1, 201]) { repository.contexts[index]!.salaryStructure!.currencyCode = "EUR"; }
    repository.contexts[202]!.salaryStructure = null;
    repository.contexts[203]!.employmentPeriod = null;
    repository.rates.set("INR", [{ id: "rate-inr", effectiveDate: "2026-04-30", ratePerUsd: "2" }]);
    const rates = vi.spyOn(repository, "findApplicableRatesByCurrency");
    const payroll = new PayrollService(repository, () => calculatedAt);

    const result = await payroll.generate({
      ...generationInput,
      employeeIds: repository.contexts.map((context) => context.employee.id),
    });

    expect(result.createdCount).toBe(203);
    expect(result.skipped.map((employee) => employee.reason)).toEqual([
      "NO_ACTIVE_SALARY_STRUCTURE", "NO_ELIGIBLE_DAYS",
    ]);
    expect(rates).toHaveBeenCalledTimes(1);
    for (const index of [0, 200]) {
      expect(result.records.find((record) => record.employeeId === repository.contexts[index]!.employee.id)?.grossUsd)
        .toBe("1500.00");
    }
    for (const index of [1, 201]) {
      expect(result.records.find((record) => record.employeeId === repository.contexts[index]!.employee.id)?.grossUsd)
        .toBeNull();
    }
    expect(new Set(result.records.map((record) => record.calculatedAt))).toEqual(new Set([calculatedAt.toISOString()]));
  });

  it("settles in-flight saves before failing, stops later batches and allows a safe retry", async () => {
    const repository = new InMemoryPayrollRepository();
    repository.contexts.push(...Array.from({ length: 205 }, (_, index) => createPayrollContext(index)));
    const findContexts = vi.spyOn(repository, "findEligibleContextsForPeriod");
    const save = repository.upsertDraftRecord.bind(repository);
    const failure = new Error("Synthetic persistence failure");
    let activeSaves = 0;
    const saveSpy = vi.spyOn(repository, "upsertDraftRecord").mockImplementation(async (data) => {
      if (data.employeeId === repository.contexts[0]!.employee.id) { throw failure; }
      activeSaves += 1;
      try {
        await new Promise<void>((resolve) => setImmediate(resolve));
        return await save(data);
      } finally {
        activeSaves -= 1;
      }
    });
    const payroll = new PayrollService(repository, () => calculatedAt);

    try {
      await expect(payroll.generate(generationInput)).rejects.toBe(failure);
      expect(activeSaves).toBe(0);
      expect(findContexts).toHaveBeenCalledTimes(1);
      expect(repository.records).toHaveLength(4);
    } finally {
      await new Promise<void>((resolve) => setImmediate(resolve));
      saveSpy.mockRestore();
    }

    const retry = await payroll.generate(generationInput);

    expect(retry.createdCount).toBe(201);
    expect(retry.recalculatedCount).toBe(4);
    expect(repository.records).toHaveLength(205);
  });

  it("processes at most five employees concurrently", async () => {
    const repository = new InMemoryPayrollRepository();
    repository.contexts.push(...Array.from({ length: 12 }, (_, index) => createPayrollContext(index)));
    const save = repository.upsertDraftRecord.bind(repository);
    let activeSaves = 0;
    let maximumActiveSaves = 0;
    vi.spyOn(repository, "upsertDraftRecord").mockImplementation(async (data) => {
      activeSaves += 1;
      maximumActiveSaves = Math.max(maximumActiveSaves, activeSaves);
      try {
        await new Promise<void>((resolve) => setImmediate(resolve));
        return await save(data);
      } finally {
        activeSaves -= 1;
      }
    });

    const result = await new PayrollService(repository, () => calculatedAt).generate(generationInput);

    expect(result.createdCount).toBe(12);
    expect(maximumActiveSaves).toBe(5);
    expect(activeSaves).toBe(0);
    expect(result.records.map((record) => record.employeeCodeSnapshot)).toEqual(
      repository.contexts.map((context) => context.employee.employeeCode),
    );
  });

  it("reads employee contexts in bounded batches and generates every employee once", async () => {
    const repository = new InMemoryPayrollRepository();
    repository.contexts.push(...Array.from({ length: 205 }, (_, index) => createPayrollContext(index)));
    const findContexts = vi.spyOn(repository, "findEligibleContextsForPeriod");
    const payroll = new PayrollService(repository, () => calculatedAt);

    const result = await payroll.generate(generationInput);

    expect(result.createdCount).toBe(205);
    expect(new Set(result.records.map((record) => record.employeeId)).size).toBe(205);
    expect(result.records.every((record) => record.grossAmount === "3000.00")).toBe(true);
    expect(findContexts).toHaveBeenNthCalledWith(1, "2026-04-01", "2026-04-30", {
      limit: 200,
    });
    expect(findContexts).toHaveBeenNthCalledWith(2, "2026-04-01", "2026-04-30", {
      limit: 200, afterEmployeeId: repository.contexts[199]!.employee.id,
    });
    expect(findContexts).toHaveBeenCalledTimes(2);
  });
});
