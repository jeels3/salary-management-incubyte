import { describe, expect, it, vi } from "vitest";
import { PayrollService } from "../../src/payroll/application/payroll.service.js";
import { PayrollError } from "../../src/payroll/domain/payroll.errors.js";
import type { PayrollEligibleEmployeeContext } from "../../src/payroll/domain/payroll.repository.js";
import {
  InMemoryPayrollQueue,
  InMemoryPayrollRepository,
  InMemoryPayrollRunRepository,
} from "../support/payroll.js";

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

  it("keeps committed pages and retries when a later write batch fails", async () => {
    const repository = new InMemoryPayrollRepository();
    repository.contexts.push(...Array.from({ length: 405 }, (_, index) => createPayrollContext(index)));
    const findContexts = vi.spyOn(repository, "findEligibleContextsForPeriod");
    const save = repository.upsertDraftRecords.bind(repository);
    const failure = new Error("Synthetic persistence failure");
    const writeBatch = vi.spyOn(repository, "upsertDraftRecords")
      .mockImplementationOnce(save)
      .mockRejectedValueOnce(failure);
    const payroll = new PayrollService(repository, () => calculatedAt);

    await expect(payroll.generate(generationInput)).rejects.toBe(failure);
    expect(findContexts).toHaveBeenCalledTimes(2);
    expect(repository.records).toHaveLength(200);
    writeBatch.mockRestore();

    const retry = await payroll.generate(generationInput);

    expect(retry.createdCount).toBe(205);
    expect(retry.recalculatedCount).toBe(200);
    expect(repository.records).toHaveLength(405);
  });

  it("submits multiple calculated payrolls in one repository write", async () => {
    const repository = new InMemoryPayrollRepository();
    repository.contexts.push(createPayrollContext(1), createPayrollContext(2));
    const writeBatch = vi.spyOn(repository, "upsertDraftRecords");

    const result = await new PayrollService(repository, () => calculatedAt).generate(generationInput);

    expect(result.createdCount).toBe(2);
    expect(writeBatch).toHaveBeenCalledTimes(1);
    expect(writeBatch.mock.calls[0]?.[0]).toHaveLength(2);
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

describe("Unpaid leave day deduction service (BR-70..BR-74, AC-06.18..AC-06.24)", () => {
  it("tracks individual leave dates, sums monthly totals, spans month boundaries, and recalculates drafts", async () => {
    const repository = new InMemoryPayrollRepository();
    const employeeContext = createPayrollContext(1);
    repository.contexts.push(employeeContext);
    const payroll = new PayrollService(repository, () => new Date("2026-04-20T10:00:00.000Z"));

    const firstEntries = await payroll.recordUnpaidLeaveDates({
      employeeId: employeeContext.employee.id,
      startDate: "2026-04-10",
      leavePortion: "1",
      reason: "Family event",
    });
    expect(firstEntries).toHaveLength(1);
    expect(firstEntries[0]).toMatchObject({ leaveDate: "2026-04-10", leavePortion: "1" });

    await payroll.recordUnpaidLeaveDates({
      employeeId: employeeContext.employee.id,
      startDate: "2026-04-15",
      leavePortion: "0.5",
      reason: "Half day appointment",
    });

    const listedApril = await payroll.listUnpaidLeaveEntries({
      employeeId: employeeContext.employee.id,
      periodYear: 2026,
      periodMonth: 4,
    });
    expect(listedApril.items.map((item) => [item.leaveDate, item.leavePortion])).toEqual([
      ["2026-04-10", "1"],
      ["2026-04-15", "0.5"],
    ]);

    const projected = await payroll.getNextSalary(employeeContext.employee.id);
    expect(projected.availability).toBe("PROJECTED");
    expect(projected.unpaidLeaveDays).toBe("1.5");
    expect(projected.paidDays).toBe("28.5");
    expect(projected.grossAmount).toBe("2850.00");

    const generated = await payroll.generate(generationInput);
    expect(generated.records[0]?.unpaidLeaveDays).toBe("1.5");
    expect(generated.records[0]?.paidDays).toBe("28.5");
    expect(generated.records[0]?.grossAmount).toBe("2850.00");

    await payroll.recordUnpaidLeaveDates({
      employeeId: employeeContext.employee.id,
      startDate: "2026-04-29",
      endDate: "2026-05-02",
      reason: "Travel",
    });

    const updatedDraft = await payroll.getById(generated.records[0]!.id);
    expect(updatedDraft.unpaidLeaveDays).toBe("3.5");
    expect(updatedDraft.paidDays).toBe("26.5");
    expect(updatedDraft.grossAmount).toBe("2650.00");

    const summaries = await payroll.listUnpaidLeaves({ employeeId: employeeContext.employee.id });
    expect(summaries.items.map((s) => `${s.periodYear}-${s.periodMonth}:${s.unpaidDays}`).sort()).toEqual([
      "2026-4:3.5",
      "2026-5:2",
    ]);

    await payroll.deleteUnpaidLeaveEntry(employeeContext.employee.id, "2026-04-15");
    const afterDelete = await payroll.getById(generated.records[0]!.id);
    expect(afterDelete.unpaidLeaveDays).toBe("3");
    expect(afterDelete.paidDays).toBe("27");
    expect(afterDelete.grossAmount).toBe("2700.00");
  });

  it("rejects out-of-employment dates, half-day multi-day ranges, and edits on finalized months", async () => {
    const repository = new InMemoryPayrollRepository();
    const employeeContext = createPayrollContext(1);
    employeeContext.employmentPeriod!.startDate = "2026-04-16";
    repository.contexts.push(employeeContext);
    const payroll = new PayrollService(repository, () => calculatedAt);

    await expect(
      payroll.recordUnpaidLeaveDates({
        employeeId: employeeContext.employee.id,
        startDate: "2026-04-15",
        leavePortion: "1",
      }),
    ).rejects.toMatchObject({ code: "EMPLOYEE_NOT_ELIGIBLE" });

    await expect(
      payroll.recordUnpaidLeaveDates({
        employeeId: employeeContext.employee.id,
        startDate: "2026-04-16",
        endDate: "2026-04-17",
        leavePortion: "0.5",
      }),
    ).rejects.toMatchObject({ code: "INVALID_UNPAID_LEAVE_DAYS" });

    await payroll.recordUnpaidLeaveDates({
      employeeId: employeeContext.employee.id,
      startDate: "2026-04-20",
      endDate: "2026-04-21",
    });
    const generated = await payroll.generate(generationInput);
    await payroll.finalizeById(generated.records[0]!.id);

    await expect(
      payroll.recordUnpaidLeaveDates({
        employeeId: employeeContext.employee.id,
        startDate: "2026-04-25",
        leavePortion: "1",
      }),
    ).rejects.toBeInstanceOf(PayrollError);

    await expect(
      payroll.recordUnpaidLeaveDates({
        employeeId: employeeContext.employee.id,
        startDate: "2026-04-25",
        leavePortion: "1",
      }),
    ).rejects.toMatchObject({ code: "PAYROLL_ALREADY_FINALIZED" });

    await expect(
      payroll.deleteUnpaidLeaveEntry(employeeContext.employee.id, "2026-04-20"),
    ).rejects.toMatchObject({ code: "PAYROLL_ALREADY_FINALIZED" });
  });
});

describe("Queued payroll runs and worker batch orchestration", () => {
  it("enqueues a payroll run, rejects duplicate active runs, and chunks 205 employees into two batches", async () => {
    const repository = new InMemoryPayrollRepository();
    const runRepository = new InMemoryPayrollRunRepository();
    const queue = new InMemoryPayrollQueue(false);
    repository.contexts.push(...Array.from({ length: 205 }, (_, index) => createPayrollContext(index)));
    const payroll = new PayrollService(repository, () => calculatedAt, undefined, runRepository, queue);

    const queued = await payroll.startGeneration(generationInput);
    expect(queued.status).toBe("QUEUED");
    expect(queued.paydayDate).toBe("2026-05-05");
    expect(queue.runJobs).toEqual([{ runId: queued.id }]);

    await expect(payroll.startGeneration(generationInput)).rejects.toMatchObject({
      code: "PAYROLL_RUN_IN_PROGRESS",
    });

    await payroll.planRunBatches(queued.id);
    const running = await payroll.getRunById(queued.id);
    expect(running.status).toBe("RUNNING");
    expect(running.totalEmployees).toBe(205);
    expect(running.totalBatches).toBe(2);
    expect(queue.batchJobs).toHaveLength(2);
    expect(queue.batchJobs[0]?.employeeIds).toHaveLength(200);
    expect(queue.batchJobs[1]?.employeeIds).toHaveLength(5);

    for (const batch of queue.batchJobs) {
      await payroll.processBatch(batch);
    }

    const completed = await payroll.getRunById(queued.id);
    expect(completed.status).toBe("COMPLETED");
    expect(completed.completedBatches).toBe(2);
    expect(completed.createdCount).toBe(205);
    expect(completed.recalculatedCount).toBe(0);
    expect(completed.skippedCount).toBe(0);
    expect(completed.skipped).toEqual([]);
  });

  it("records detailed PayrollRunSkipped entries for pre-calculation and finalized skips without duplicating on retry", async () => {
    const repository = new InMemoryPayrollRepository();
    const runRepository = new InMemoryPayrollRunRepository();
    const queue = new InMemoryPayrollQueue(true);
    const finalizedCtx = createPayrollContext(1);
    const noStructureCtx = createPayrollContext(2);
    noStructureCtx.salaryStructure = null;
    const noPeriodCtx = createPayrollContext(3);
    noPeriodCtx.employmentPeriod = null;
    const activeCtx = createPayrollContext(4);
    repository.contexts.push(finalizedCtx, noStructureCtx, noPeriodCtx, activeCtx);

    const payroll = new PayrollService(repository, () => calculatedAt, undefined, runRepository, queue);
    queue.bindService(payroll);

    await payroll.generate({ ...generationInput, employeeIds: [finalizedCtx.employee.id] });
    const finalizedRecord = repository.records[0]!;
    await payroll.finalizeById(finalizedRecord.id);

    const run = await payroll.startGeneration(generationInput);
    const completed = await payroll.getRunById(run.id);

    expect(completed.status).toBe("COMPLETED");
    expect(completed.createdCount).toBe(1);
    expect(completed.skippedCount).toBe(3);
    expect(completed.skipped).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          employeeId: finalizedCtx.employee.id,
          employeeCode: finalizedCtx.employee.employeeCode,
          employeeName: finalizedCtx.employee.fullName,
          reason: "ALREADY_FINALIZED",
          detail: expect.any(String),
        }),
        expect.objectContaining({
          employeeId: noStructureCtx.employee.id,
          employeeCode: noStructureCtx.employee.employeeCode,
          employeeName: noStructureCtx.employee.fullName,
          reason: "NO_ACTIVE_SALARY_STRUCTURE",
          detail: expect.any(String),
        }),
        expect.objectContaining({
          employeeId: noPeriodCtx.employee.id,
          employeeCode: noPeriodCtx.employee.employeeCode,
          employeeName: noPeriodCtx.employee.fullName,
          reason: "NO_ELIGIBLE_DAYS",
          detail: expect.any(String),
        }),
      ]),
    );

    await payroll.processBatch(queue.batchJobs[0]!);
    const afterRetry = await payroll.getRunById(run.id);
    expect(afterRetry.skippedCount).toBe(3);
    expect(afterRetry.skipped).toHaveLength(3);
  });

  it("marks a run COMPLETED immediately when zero eligible employees match", async () => {
    const repository = new InMemoryPayrollRepository();
    const runRepository = new InMemoryPayrollRunRepository();
    const queue = new InMemoryPayrollQueue(true);
    const payroll = new PayrollService(repository, () => calculatedAt, undefined, runRepository, queue);
    queue.bindService(payroll);

    const run = await payroll.startGeneration(generationInput);
    const completed = await payroll.getRunById(run.id);
    expect(completed.status).toBe("COMPLETED");
    expect(completed.totalEmployees).toBe(0);
    expect(completed.totalBatches).toBe(0);
  });

  it("excludes already-finalized employees from BullMQ batches and completes with zero batches when all are finalized", async () => {
    const repository = new InMemoryPayrollRepository();
    const runRepository = new InMemoryPayrollRunRepository();
    const queue = new InMemoryPayrollQueue(false);
    const finalizedA = createPayrollContext(1);
    const finalizedB = createPayrollContext(2);
    const draftPending = createPayrollContext(3);
    repository.contexts.push(finalizedA, finalizedB, draftPending);

    const payroll = new PayrollService(repository, () => calculatedAt, undefined, runRepository, queue, 2);
    await payroll.generate(generationInput);
    await payroll.finalizeById(repository.records.find((r) => r.employeeId === finalizedA.employee.id)!.id);
    await payroll.finalizeById(repository.records.find((r) => r.employeeId === finalizedB.employee.id)!.id);

    const mixedRun = await payroll.startGeneration(generationInput);
    await payroll.planRunBatches(mixedRun.id);

    expect(queue.batchJobs).toHaveLength(1);
    expect(queue.batchJobs[0]?.employeeIds).toEqual([draftPending.employee.id]);
    await payroll.processBatch(queue.batchJobs[0]!);

    const mixedCompleted = await payroll.getRunById(mixedRun.id);
    expect(mixedCompleted.status).toBe("COMPLETED");
    expect(mixedCompleted.totalEmployees).toBe(3);
    expect(mixedCompleted.totalBatches).toBe(1);
    expect(mixedCompleted.recalculatedCount).toBe(1);
    expect(mixedCompleted.skippedCount).toBe(2);
    expect(mixedCompleted.skipped.map((entry) => entry.employeeId)).toEqual([
      finalizedA.employee.id,
      finalizedB.employee.id,
    ]);

    await payroll.finalizeById(repository.records.find((r) => r.employeeId === draftPending.employee.id)!.id);
    const allFinalizedRun = await payroll.startGeneration(generationInput);
    await payroll.planRunBatches(allFinalizedRun.id);

    const allFinalizedCompleted = await payroll.getRunById(allFinalizedRun.id);
    expect(allFinalizedCompleted.status).toBe("COMPLETED");
    expect(allFinalizedCompleted.totalEmployees).toBe(3);
    expect(allFinalizedCompleted.totalBatches).toBe(0);
    expect(allFinalizedCompleted.skippedCount).toBe(3);
    expect(queue.batchJobs).toHaveLength(1);
  });

  it("preloads FX rates once during planning and uses configured batchSize without re-querying rates per batch", async () => {
    const repository = new InMemoryPayrollRepository();
    const runRepository = new InMemoryPayrollRunRepository();
    const queue = new InMemoryPayrollQueue(false);
    repository.rates.set("INR", [{ id: "rate-inr-1", effectiveDate: "2026-04-01", ratePerUsd: "80.000000" }]);
    const contexts = Array.from({ length: 5 }, (_, index) => {
      const ctx = createPayrollContext(index + 1);
      ctx.salaryStructure!.currencyCode = "INR";
      return ctx;
    });
    repository.contexts.push(...contexts);
    const rateQuerySpy = vi.spyOn(repository, "findApplicableRatesByCurrency");

    const payroll = new PayrollService(repository, () => calculatedAt, undefined, runRepository, queue, 2);
    const run = await payroll.startGeneration(generationInput);
    await payroll.planRunBatches(run.id);
    rateQuerySpy.mockClear();

    expect(queue.batchJobs.map((job) => job.employeeIds.length)).toEqual([2, 2, 1]);
    for (const batch of queue.batchJobs) {
      await payroll.processBatch(batch);
    }

    const completed = await payroll.getRunById(run.id);
    expect(completed.status).toBe("COMPLETED");
    expect(completed.createdCount).toBe(5);
    expect(rateQuerySpy).not.toHaveBeenCalled();
    expect(repository.records[0]?.appliedFxRate).toBe("80.000000");
  });
});
