import { randomUUID } from "node:crypto";
import request from "supertest";
import { expect, it } from "vitest";
import { seedCurrencies } from "../../prisma/seed.js";
import { createAnalyticsService } from "../../src/analytics/analytics.js";
import { buildApp } from "../../src/app.js";
import { createAuthenticationServices } from "../../src/auth/authentication.js";
import { createDatabase } from "../../src/db.js";
import { createEmployeeService } from "../../src/employees/employees.js";
import { createFxService } from "../../src/fx/fx.js";
import type { Prisma } from "../../src/generated/prisma/client.js";
import { createPayrollService } from "../../src/payroll/payroll.js";
import { InMemoryPayrollQueue } from "../support/payroll.js";

it("aggregates finalized payroll snapshots normalized to USD, excludes drafts, and preserves historical departments (FR-08, AC-08.1..08.9)", async () => {
  await withDatabaseTransaction(async (transaction) => {
    await seedCurrencies(transaction);
    const queue = new InMemoryPayrollQueue(true);
    const payroll = createPayrollService(transaction, { queue });
    queue.bindService(payroll);
    const app = buildApp({
      authentication: createAuthenticationServices(transaction),
      employees: createEmployeeService(transaction),
      fx: createFxService(transaction),
      payroll,
      analytics: createAnalyticsService(transaction),
    });
    await app.ready();
    try {
      const hrCredentials = { email: `hr-an-${randomUUID()}@example.test`, password: "HrPass1!" };
      await request(app.server).post("/auth/register").send(hrCredentials).expect(201);
      const login = await request(app.server).post("/auth/login").send(hrCredentials).expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      const suffix = randomUUID().slice(0, 6).toUpperCase();
      const customCountry = `Country_${suffix}`;

      await request(app.server)
        .post("/fx-rates")
        .set("Authorization", authorization)
        .send({ currencyCode: "INR", ratePerUsd: "85", effectiveDate: "2026-01-15" })
        .expect(201);

      const empIndia = await request(app.server)
        .post("/employees")
        .set("Authorization", authorization)
        .send({
          employeeCode: `EMP-A1-${suffix}`,
          email: `a1-${suffix.toLowerCase()}@acme.test`,
          fullName: "Analytics India",
          country: customCountry,
          department: "Engineering",
          jobTitle: "Engineer",
          employmentType: "FULL_TIME",
          joiningDate: "2026-01-01",
        })
        .expect(201);

      const empUs = await request(app.server)
        .post("/employees")
        .set("Authorization", authorization)
        .send({
          employeeCode: `EMP-A2-${suffix}`,
          email: `a2-${suffix.toLowerCase()}@acme.test`,
          fullName: "Analytics US",
          country: customCountry,
          department: "Finance",
          jobTitle: "Analyst",
          employmentType: "FULL_TIME",
          joiningDate: "2026-01-01",
        })
        .expect(201);

      await transaction.salaryStructure.create({
        data: {
          employeeId: empIndia.body.data.id,
          employmentPeriodId: empIndia.body.data.employmentPeriods[0].id,
          currencyCode: "INR",
          effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
          components: {
            create: [
              {
                componentCode: "BASIC",
                componentName: "Basic Salary",
                category: "EARNING",
                calculationType: "FIXED",
                percentageBasis: null,
                isProratable: true,
                value: "85000.00",
                sortOrder: 0,
              },
              {
                componentCode: "PF",
                componentName: "Provident Fund",
                category: "DEDUCTION",
                calculationType: "PERCENTAGE",
                percentageBasis: "BASIC",
                isProratable: true,
                value: "10",
                sortOrder: 1,
              },
              {
                componentCode: "GRATUITY",
                componentName: "Employer Gratuity",
                category: "EMPLOYER_CONTRIBUTION",
                calculationType: "PERCENTAGE",
                percentageBasis: "BASIC",
                isProratable: true,
                value: "5",
                sortOrder: 2,
              },
            ],
          },
        },
      });

      await transaction.salaryStructure.create({
        data: {
          employeeId: empUs.body.data.id,
          employmentPeriodId: empUs.body.data.employmentPeriods[0].id,
          currencyCode: "USD",
          effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
          components: {
            create: [
              {
                componentCode: "BASIC",
                componentName: "Basic Salary",
                category: "EARNING",
                calculationType: "FIXED",
                percentageBasis: null,
                isProratable: true,
                value: "3000.00",
                sortOrder: 0,
              },
            ],
          },
        },
      });

      await request(app.server)
        .post("/payroll/generate")
        .set("Authorization", authorization)
        .send({
          periodYear: 2026,
          periodMonth: 1,
          paydayDay: 5,
          employeeIds: [empIndia.body.data.id, empUs.body.data.id],
        })
        .expect(202);

      await request(app.server)
        .post("/payroll/finalize")
        .set("Authorization", authorization)
        .send({
          periodYear: 2026,
          periodMonth: 1,
          employeeIds: [empIndia.body.data.id, empUs.body.data.id],
        })
        .expect(200);

      await request(app.server)
        .patch(`/employees/${empIndia.body.data.id}`)
        .set("Authorization", authorization)
        .send({ department: "Operations" })
        .expect(200);

      await request(app.server)
        .post("/payroll/generate")
        .set("Authorization", authorization)
        .send({
          periodYear: 2026,
          periodMonth: 2,
          paydayDay: 5,
          employeeIds: [empIndia.body.data.id, empUs.body.data.id],
        })
        .expect(202);

      const janGross = await request(app.server)
        .get(`/analytics/salary?country=${encodeURIComponent(customCountry)}`)
        .set("Authorization", authorization)
        .expect(200);

      expect(janGross.body.data.metric).toBe("gross");
      expect(janGross.body.data.headcount).toBe(2);
      expect(janGross.body.data.totals.grossUsd).toBe("4000.00");
      expect(janGross.body.data.averageUsd).toBe("2000.00");
      expect(janGross.body.data.medianUsd).toBe("2000.00");
      expect(janGross.body.data.minUsd).toBe("1000.00");
      expect(janGross.body.data.maxUsd).toBe("3000.00");
      expect(janGross.body.data.byDepartment.map((d: { key: string }) => d.key).sort()).toEqual([
        "Engineering",
        "Finance",
      ]);
      expect(janGross.body.data.monthlyTrend).toHaveLength(1);
      expect(janGross.body.data.byComponent.find((c: { componentCode: string }) => c.componentCode === "PF").totalUsd).toBe("100.00");

      const janNet = await request(app.server)
        .get(`/analytics/salary?metric=net&country=${encodeURIComponent(customCountry)}`)
        .set("Authorization", authorization)
        .expect(200);
      expect(janNet.body.data.totals.selectedMetricUsd).toBe("3900.00");

      const janCtc = await request(app.server)
        .get(`/analytics/salary?metric=ctc&country=${encodeURIComponent(customCountry)}`)
        .set("Authorization", authorization)
        .expect(200);
      expect(janCtc.body.data.totals.selectedMetricUsd).toBe("4050.00");

      const empty = await request(app.server)
        .get(`/analytics/salary?country=NOPE_${suffix}`)
        .set("Authorization", authorization)
        .expect(200);
      expect(empty.body.data.headcount).toBe(0);
      expect(empty.body.data.totals.selectedMetricUsd).toBe("0.00");
      expect(empty.body.data.averageUsd).toBeNull();
      expect(empty.body.data.medianUsd).toBeNull();
      expect(empty.body.data.minUsd).toBeNull();
      expect(empty.body.data.maxUsd).toBeNull();
    } finally {
      await app.close();
    }
  });
});

async function withDatabaseTransaction(verify: (transaction: Prisma.TransactionClient) => Promise<void>) {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) {
    throw new Error("TEST_DATABASE_URL is required for integration tests");
  }
  const database = createDatabase(connectionString);
  const rollback = new Error("Rollback synthetic analytics fixtures");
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
