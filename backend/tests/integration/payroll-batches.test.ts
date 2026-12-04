import { randomUUID } from "node:crypto";
import type { ConnectionOptions } from "bullmq";
import { expect, it, vi } from "vitest";
import { seedCurrencies } from "../../prisma/seed.js";
import { createDatabase } from "../../src/db.js";
import { PayrollService } from "../../src/payroll/application/payroll.service.js";
import { BullmqPayrollQueue } from "../../src/payroll/infrastructure/bullmq-payroll.queue.js";
import { createPayrollWorker } from "../../src/payroll/infrastructure/bullmq-payroll.worker.js";
import { PrismaPayrollRunRepository } from "../../src/payroll/infrastructure/prisma-payroll-run.repository.js";
import { PrismaPayrollRepository } from "../../src/payroll/infrastructure/prisma-payroll.repository.js";
import { createRedisConnection } from "../../src/payroll/infrastructure/redis.js";

it("generates across PostgreSQL batches and retries without duplicating or changing finalized payroll", async () => {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) { throw new Error("TEST_DATABASE_URL is required for integration tests"); }
  const database = createDatabase(connectionString);
  const suffix = randomUUID().slice(0, 8);
  const employees = Array.from({ length: 201 }, (_, index) => ({
    id: randomUUID(), employeeCode: `ASYNC-${suffix}-${String(index).padStart(3, "0")}`,
    email: `async-${suffix}-${index}@example.test`, fullName: `Synthetic Batch Employee ${index}`,
    country: "United States", department: "Engineering", jobTitle: "Engineer",
    employmentType: "FULL_TIME" as const,
  }));
  const employeeIds = employees.map((employee) => employee.id);
  const periods = employees.map((employee) => ({
    id: randomUUID(), employeeId: employee.id, startDate: new Date("2026-04-01T00:00:00.000Z"),
  }));
  const structures = periods.map((period) => ({
    id: randomUUID(), employeeId: period.employeeId, employmentPeriodId: period.id,
    currencyCode: "USD", effectiveFrom: new Date("2026-04-01T00:00:00.000Z"),
  }));
  const structureIds = structures.map((structure) => structure.id);

  try {
    await seedCurrencies(database);
    await database.employee.createMany({ data: employees });
    await database.employmentPeriod.createMany({ data: periods });
    await database.salaryStructure.createMany({ data: structures });
    await database.salaryStructureComponent.createMany({ data: structures.map((structure) => ({
      salaryStructureId: structure.id, componentCode: "BASIC", componentName: "Basic Salary",
      category: "EARNING" as const, calculationType: "FIXED" as const, isProratable: true,
      value: "3000.00", sortOrder: 0,
    })) });
    const repository = new PrismaPayrollRepository(database);
    const payroll = new PayrollService(repository);
    const input = { periodYear: 2026, periodMonth: 4, paydayDay: 5, employeeIds };

    const generated = await payroll.generate(input);

    expect(generated.createdCount).toBe(201);
    expect(generated.skippedCount).toBe(0);
    expect(generated.records.map((record) => record.employeeCodeSnapshot)).toEqual(
      employees.map((employee) => employee.employeeCode),
    );
    expect(new Set(generated.records.map((record) => record.netAmount))).toEqual(new Set(["3000"]));
    const finalized = await payroll.finalizeById(generated.records[0]!.id);
    await database.salaryStructureComponent.updateMany({
      where: { salaryStructureId: { in: structureIds } }, data: { value: "6000.00" },
    });

    const saveBatch = repository.upsertDraftRecords.bind(repository);
    const writeBatch = vi.spyOn(repository, "upsertDraftRecords").mockImplementationOnce((drafts) => {
      const invalidBatch = drafts.map((draft) => draft.employeeId === finalized.employeeId ? draft : {
        ...draft, components: [...draft.components, draft.components[0]!],
      });
      return saveBatch(invalidBatch);
    });

    try {
      await expect(payroll.generate(input)).rejects.toMatchObject({ code: "P2002" });
    } finally {
      writeBatch.mockRestore();
    }
    const rolledBackDrafts = await database.payrollRecord.findMany({
      where: { employeeId: { in: employeeIds }, status: "DRAFT" },
      include: { components: true },
    });
    expect(rolledBackDrafts).toHaveLength(200);
    for (const draft of rolledBackDrafts) {
      expect(draft.netAmount.toString()).toBe("3000");
      expect(draft.components.map((component) => component.calculatedAmount.toString())).toEqual(["3000"]);
    }

    const retry = await payroll.generate(input);

    expect(retry.createdCount).toBe(0);
    expect(retry.recalculatedCount).toBe(200);
    expect(retry.skipped).toEqual([{
      employeeId: finalized.employeeId, employeeCode: finalized.employeeCodeSnapshot, reason: "ALREADY_FINALIZED",
    }]);
    expect(new Set(retry.records.map((record) => record.netAmount))).toEqual(new Set(["6000"]));
    expect(await payroll.getById(finalized.id)).toEqual(finalized);
    expect(await database.payrollRecord.count({ where: { employeeId: { in: employeeIds } } })).toBe(201);
  } finally {
    await database.payrollRecord.deleteMany({ where: { employeeId: { in: employeeIds } } });
    await database.salaryStructure.deleteMany({ where: { employeeId: { in: employeeIds } } });
    await database.employmentPeriod.deleteMany({ where: { employeeId: { in: employeeIds } } });
    await database.employee.deleteMany({ where: { id: { in: employeeIds } } });
    await database.$disconnect();
  }
});

it("processes queued payroll runs through Redis/BullMQ workers and stores PayrollRunSkipped JSON in payroll_runs", async () => {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) { throw new Error("TEST_DATABASE_URL is required for integration tests"); }
  const redisUrl = process.env.REDIS_URL ?? "redis://127.0.0.1:6379";
  const database = createDatabase(connectionString);
  const suffix = randomUUID().slice(0, 8);
  const queueName = `payroll-test-${suffix}`;
  const queueRedis = createRedisConnection(redisUrl);
  const workerRedis = createRedisConnection(redisUrl);
  const queue = new BullmqPayrollQueue(queueRedis as unknown as ConnectionOptions, queueName);
  const repository = new PrismaPayrollRepository(database);
  const runRepository = new PrismaPayrollRunRepository(database);
  const payroll = new PayrollService(repository, () => new Date(), undefined, runRepository, queue);
  const worker = createPayrollWorker({
    connection: workerRedis as unknown as ConnectionOptions,
    payrollService: payroll,
    queueName,
    concurrency: 4,
  });

  const employees = Array.from({ length: 205 }, (_, index) => ({
    id: randomUUID(),
    employeeCode: `MQ-${suffix}-${String(index).padStart(3, "0")}`,
    email: `mq-${suffix}-${index}@example.test`,
    fullName: `Queue Employee ${index}`,
    country: "United States",
    department: "Engineering",
    jobTitle: "Engineer",
    employmentType: "FULL_TIME" as const,
  }));
  const employeeIds = employees.map((employee) => employee.id);
  const periods = employees.map((employee) => ({
    id: randomUUID(),
    employeeId: employee.id,
    startDate: new Date("2026-04-01T00:00:00.000Z"),
  }));
  const noStructureEmployee = employees[204]!;
  const finalizedEmployee = employees[0]!;
  const structures = periods.slice(0, 204).map((period) => ({
    id: randomUUID(),
    employeeId: period.employeeId,
    employmentPeriodId: period.id,
    currencyCode: "USD",
    effectiveFrom: new Date("2026-04-01T00:00:00.000Z"),
  }));
  let runId: string | null = null;

  try {
    await seedCurrencies(database);
    await database.employee.createMany({ data: employees });
    await database.employmentPeriod.createMany({ data: periods });
    await database.salaryStructure.createMany({ data: structures });
    await database.salaryStructureComponent.createMany({
      data: structures.map((structure) => ({
        salaryStructureId: structure.id,
        componentCode: "BASIC",
        componentName: "Basic Salary",
        category: "EARNING" as const,
        calculationType: "FIXED" as const,
        isProratable: true,
        value: "3000.00",
        sortOrder: 0,
      })),
    });

    const preGenerated = await payroll.generate({
      periodYear: 2026,
      periodMonth: 4,
      paydayDay: 5,
      employeeIds: [finalizedEmployee.id],
    });
    await payroll.finalizeById(preGenerated.records[0]!.id);

    const queuedRun = await payroll.startGeneration({
      periodYear: 2026,
      periodMonth: 4,
      paydayDay: 5,
      employeeIds,
    });
    runId = queuedRun.id;

    let current = queuedRun;
    const deadline = Date.now() + 20_000;
    while (current.status === "QUEUED" || current.status === "RUNNING") {
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for BullMQ payroll run ${runId} (status=${current.status})`);
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
      current = await payroll.getRunById(runId);
    }

    expect(current.status).toBe("COMPLETED");
    expect(current.totalEmployees).toBe(205);
    expect(current.totalBatches).toBe(2);
    expect(current.completedBatches).toBe(2);
    expect(current.createdCount).toBe(203);
    expect(current.recalculatedCount).toBe(0);
    expect(current.skippedCount).toBe(2);
    expect(current.skipped).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          employeeId: finalizedEmployee.id,
          employeeCode: finalizedEmployee.employeeCode,
          employeeName: finalizedEmployee.fullName,
          reason: "ALREADY_FINALIZED",
          detail: expect.stringContaining("finalized"),
        }),
        expect.objectContaining({
          employeeId: noStructureEmployee.id,
          employeeCode: noStructureEmployee.employeeCode,
          employeeName: noStructureEmployee.fullName,
          reason: "NO_ACTIVE_SALARY_STRUCTURE",
          detail: expect.stringContaining("No active salary structure"),
        }),
      ]),
    );
  } finally {
    await worker.close();
    await queue.close();
    await workerRedis.quit();
    await queueRedis.quit();
    if (runId) {
      await database.payrollRun.deleteMany({ where: { id: runId } });
    }
    await database.payrollRecord.deleteMany({ where: { employeeId: { in: employeeIds } } });
    await database.salaryStructure.deleteMany({ where: { employeeId: { in: employeeIds } } });
    await database.employmentPeriod.deleteMany({ where: { employeeId: { in: employeeIds } } });
    await database.employee.deleteMany({ where: { id: { in: employeeIds } } });
    await database.$disconnect();
  }
});
