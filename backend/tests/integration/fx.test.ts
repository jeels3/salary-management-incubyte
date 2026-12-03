import { randomUUID } from "node:crypto";
import request from "supertest";
import { expect, it } from "vitest";
import { seedCurrencies } from "../../prisma/seed.js";
import { buildApp } from "../../src/app.js";
import { createAuthenticationServices } from "../../src/auth/authentication.js";
import { createDatabase } from "../../src/db.js";
import { createFxService } from "../../src/fx/fx.js";
import type { Prisma } from "../../src/generated/prisma/client.js";
import { createSalaryComponentService } from "../../src/salary-components/salary-components.js";

it("persists currencies and FX rates, selects latest <= periodEnd, and leaves finalized payroll history intact (FR-07, AC-07.1..07.6)", async () => {
  await withDatabaseTransaction(async (transaction) => {
    await seedCurrencies(transaction);
    const app = buildApp({
      authentication: createAuthenticationServices(transaction),
      salaryComponents: createSalaryComponentService(transaction),
      fx: createFxService(transaction),
    });
    await app.ready();
    try {
      const hrCredentials = { email: `hr-${randomUUID()}@example.test`, password: "HrPass1!" };
      await request(app.server).post("/auth/register").send(hrCredentials).expect(201);
      const login = await request(app.server).post("/auth/login").send(hrCredentials).expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      const customCode = "XAB";
      await request(app.server)
        .post("/currencies")
        .set("Authorization", authorization)
        .send({ code: customCode, name: "Synthetic Dollar", decimalPrecision: 2 })
        .expect(201);

      const allCurrencies = await request(app.server)
        .get("/currencies?includeInactive=true")
        .set("Authorization", authorization)
        .expect(200);
      expect(allCurrencies.body.data.map((c: { code: string }) => c.code)).toContain(customCode);

      await request(app.server)
        .patch("/currencies/USD")
        .set("Authorization", authorization)
        .send({ isActive: false })
        .expect(400);

      await request(app.server)
        .post("/fx-rates")
        .set("Authorization", authorization)
        .send({ currencyCode: customCode, ratePerUsd: "84", effectiveDate: "2026-01-15" })
        .expect(201);
      const jan31Rate = await request(app.server)
        .post("/fx-rates")
        .set("Authorization", authorization)
        .send({ currencyCode: customCode, ratePerUsd: "85", effectiveDate: "2026-01-31" })
        .expect(201);
      await request(app.server)
        .post("/fx-rates")
        .set("Authorization", authorization)
        .send({ currencyCode: customCode, ratePerUsd: "86", effectiveDate: "2026-02-01" })
        .expect(201);

      const applicable = await request(app.server)
        .get(`/fx-rates/applicable?currencyCode=${customCode}&asOf=2026-01-31`)
        .set("Authorization", authorization)
        .expect(200);
      expect(applicable.body.data.id).toBe(jan31Rate.body.data.id);
      expect(applicable.body.data.ratePerUsd).toBe("85");

      const converted = await request(app.server)
        .post("/fx-rates/convert")
        .set("Authorization", authorization)
        .send({ currencyCode: customCode, amount: "85000", asOf: "2026-01-31" })
        .expect(200);
      expect(converted.body.data.usdAmount).toBe("1000.00");

      const empSuffix = randomUUID().slice(0, 6).toUpperCase();
      const employee = await transaction.employee.create({
        data: {
          employeeCode: `EMP-FX-${empSuffix}`,
          email: `fx-${empSuffix.toLowerCase()}@acme.test`,
          fullName: "FX Snapshot User",
          country: "India",
          department: "Finance",
          jobTitle: "Analyst",
          employmentType: "FULL_TIME",
          employmentPeriods: { create: { startDate: new Date("2026-01-01T00:00:00.000Z") } },
        },
        include: { employmentPeriods: true },
      });
      const structure = await transaction.salaryStructure.create({
        data: {
          employeeId: employee.id,
          employmentPeriodId: employee.employmentPeriods[0].id,
          currencyCode: customCode,
          effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
        },
      });
      const finalizedPayroll = await transaction.payrollRecord.create({
        data: {
          employeeId: employee.id,
          employmentPeriodId: employee.employmentPeriods[0].id,
          salaryStructureId: structure.id,
          fxRateId: jan31Rate.body.data.id,
          periodYear: 2026,
          periodMonth: 1,
          paydayDay: 5,
          paydayDate: new Date("2026-02-05T00:00:00.000Z"),
          status: "FINALIZED",
          employeeCodeSnapshot: employee.employeeCode,
          employeeNameSnapshot: employee.fullName,
          countrySnapshot: employee.country,
          departmentSnapshot: employee.department,
          jobTitleSnapshot: employee.jobTitle,
          employmentTypeSnapshot: employee.employmentType,
          eligibleDays: 31,
          unpaidLeaveDays: 0,
          paidDays: 31,
          calendarDaysInMonth: 31,
          currencyCode: customCode,
          appliedFxRate: "85",
          grossAmount: "85000",
          deductionsAmount: "0",
          netAmount: "85000",
          employerContributionsAmount: "0",
          ctcAmount: "85000",
          grossUsd: "1000",
          deductionsUsd: "0",
          netUsd: "1000",
          employerContributionsUsd: "0",
          ctcUsd: "1000",
          calculatedAt: new Date("2026-02-01T00:00:00.000Z"),
          finalizedAt: new Date("2026-02-01T00:00:00.000Z"),
        },
      });

      await request(app.server)
        .post("/fx-rates")
        .set("Authorization", authorization)
        .send({ currencyCode: customCode, ratePerUsd: "90", effectiveDate: "2026-03-01" })
        .expect(201);

      const storedPayroll = await transaction.payrollRecord.findUniqueOrThrow({
        where: { id: finalizedPayroll.id },
      });
      expect(storedPayroll.appliedFxRate?.toString()).toBe("85");
      expect(storedPayroll.grossUsd?.toString()).toBe("1000");
    } finally {
      await app.close();
    }
  });
});

it("enforces positive FX rate CHECK constraint in PostgreSQL (BR-56, AC-07.2)", async () => {
  await withDatabaseTransaction(async (transaction) => {
    await seedCurrencies(transaction);
    await expect(
      transaction.fxRate.create({
        data: {
          currencyCode: "INR",
          ratePerUsd: "0",
          effectiveDate: new Date("2026-01-01T00:00:00.000Z"),
        },
      }),
    ).rejects.toThrow();
  });
});

async function withDatabaseTransaction(verify: (transaction: Prisma.TransactionClient) => Promise<void>) {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) {
    throw new Error("TEST_DATABASE_URL is required for integration tests");
  }
  const database = createDatabase(connectionString);
  const rollback = new Error("Rollback synthetic FX fixtures");
  try {
    await database.$transaction(async (transaction) => {
      await verify(transaction);
      throw rollback;
    }, { timeout: 25_000 });
  } catch (error) {
    if (error !== rollback) {
      throw error;
    }
  } finally {
    await database.$disconnect();
  }
}
