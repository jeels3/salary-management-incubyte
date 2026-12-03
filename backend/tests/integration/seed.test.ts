import { expect, it } from "vitest";
import { createDatabase } from "../../src/db.js";
import type { Prisma } from "../../src/generated/prisma/client.js";
import { seedDatabase, seedIfEmpty } from "../../src/seed/seed-database.js";

it("seeds related compensation and payroll tables idempotently inside PostgreSQL", async () => {
  await withDatabaseTransaction(async (transaction) => {
    const initialSyntheticCount = await transaction.employee.count({
      where: { employeeCode: { startsWith: "ACME-" } },
    });
    const firstRun = await seedDatabase(transaction, { employeeCount: 25 });
    expect(firstRun.seeded).toBe(initialSyntheticCount < 25);
    expect(firstRun.employeeCount).toBeGreaterThanOrEqual(25);
    expect(firstRun.payrollRecordCount).toBeGreaterThan(0);

    const [
      currencyCount,
      fxRateCount,
      componentCount,
      templateCount,
      syntheticEmployeeCount,
      periodCount,
      structureCount,
      payrollCount,
    ] = await Promise.all([
      transaction.currency.count(),
      transaction.fxRate.count(),
      transaction.salaryComponent.count(),
      transaction.salaryTemplate.count(),
      transaction.employee.count({ where: { employeeCode: { startsWith: "ACME-" } } }),
      transaction.employmentPeriod.count(),
      transaction.salaryStructure.count(),
      transaction.payrollRecord.count(),
    ]);

    expect(currencyCount).toBeGreaterThanOrEqual(8);
    expect(fxRateCount).toBeGreaterThanOrEqual(7);
    expect(componentCount).toBeGreaterThanOrEqual(8);
    expect(templateCount).toBeGreaterThanOrEqual(8);
    expect(syntheticEmployeeCount).toBeGreaterThanOrEqual(25);
    expect(periodCount).toBeGreaterThanOrEqual(25);
    expect(structureCount).toBeGreaterThanOrEqual(25);
    expect(payrollCount).toBeGreaterThan(0);

    const secondDatabaseRun = await seedDatabase(transaction, { employeeCount: 25 });
    expect(secondDatabaseRun.seeded).toBe(false);
    expect(
      await transaction.employee.count({ where: { employeeCode: { startsWith: "ACME-" } } }),
    ).toBe(syntheticEmployeeCount);

    const secondRun = await seedIfEmpty(transaction, { employeeCount: 25 });
    expect(secondRun.seeded).toBe(false);
    expect(await transaction.payrollRecord.count()).toBe(payrollCount);
  });
});

async function withDatabaseTransaction(verify: (transaction: Prisma.TransactionClient) => Promise<void>) {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) {
    throw new Error("TEST_DATABASE_URL is required for integration tests");
  }
  const database = createDatabase(connectionString);
  const rollback = new Error("Rollback synthetic seed test");
  try {
    await database.$transaction(async (transaction) => {
      await verify(transaction);
      throw rollback;
    }, { timeout: 30_000 });
  } catch (error) {
    if (error !== rollback) {
      throw error;
    }
  } finally {
    await database.$disconnect();
  }
}
