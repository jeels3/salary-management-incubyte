import { randomUUID } from "node:crypto";
import request from "supertest";
import { expect, it } from "vitest";
import { seedCurrencies } from "../../prisma/seed.js";
import { buildApp } from "../../src/app.js";
import { createAuthenticationServices } from "../../src/auth/authentication.js";
import { createDatabase } from "../../src/db.js";
import { createEmployeeService } from "../../src/employees/employees.js";
import type { Prisma } from "../../src/generated/prisma/client.js";
import { createSalaryComponentService } from "../../src/salary-components/salary-components.js";
import { createSalaryStructureService } from "../../src/salary-structures/salary-structures.js";
import { createSalaryTemplateService } from "../../src/salary-templates/salary-templates.js";

it("persists salary assignments, revisions, backdating, termination invalidation, and reactivation assignments (FR-04, AC-03.7, AC-04.1..04.7, PD-02, PD-10)", async () => {
  await withDatabaseTransaction(async (transaction) => {
    await seedCurrencies(transaction);
    const app = buildApp({
      authentication: createAuthenticationServices(transaction),
      employees: createEmployeeService(transaction),
      salaryComponents: createSalaryComponentService(transaction),
      salaryTemplates: createSalaryTemplateService(transaction),
      salaryStructures: createSalaryStructureService(transaction),
    });
    await app.ready();
    try {
      const hrCredentials = { email: `hr-${randomUUID()}@example.test`, password: "HrPass1!" };
      await request(app.server).post("/auth/register").send(hrCredentials).expect(201);
      const login = await request(app.server).post("/auth/login").send(hrCredentials).expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      const existingBasic = await transaction.salaryComponent.findFirst({
        where: { code: { equals: "BASIC", mode: "insensitive" } },
      });
      const basic =
        existingBasic ??
        (await transaction.salaryComponent.create({
          data: {
            code: "BASIC",
            name: "Basic Salary",
            category: "EARNING",
            calculationType: "FIXED",
            defaultValue: "3000",
            defaultCurrencyCode: "USD",
            isProratable: true,
            isActive: true,
          },
        }));

      const suffix = randomUUID().slice(0, 6).toUpperCase();
      const hraRes = await request(app.server)
        .post("/salary-components")
        .set("Authorization", authorization)
        .send({
          code: `HRA_${suffix}`,
          name: "Housing Allowance",
          category: "EARNING",
          calculationType: "PERCENTAGE",
          percentageBasis: "BASIC",
          defaultValue: "20",
          isProratable: true,
        })
        .expect(201);
      const hraId: string = hraRes.body.data.id;

      const tplRes = await request(app.server)
        .post("/salary-templates")
        .set("Authorization", authorization)
        .send({
          name: `US Package ${suffix}`,
          currencyCode: "USD",
          components: [
            { componentId: basic.id, value: "3000", sortOrder: 1 },
            { componentId: hraId, value: "20", sortOrder: 2 },
          ],
        })
        .expect(201);
      const templateId: string = tplRes.body.data.id;

      const empRes = await request(app.server)
        .post("/employees")
        .set("Authorization", authorization)
        .send({
          employeeCode: `EMP-SS-${suffix}`,
          email: `ss-${suffix.toLowerCase()}@acme.test`,
          fullName: "Structure Owner",
          country: "USA",
          department: "Engineering",
          jobTitle: "Engineer",
          employmentType: "FULL_TIME",
          joiningDate: "2026-01-01",
        })
        .expect(201);
      const employeeId: string = empRes.body.data.id;
      const periodId: string = empRes.body.data.employmentPeriods[0].id;

      const initialRes = await request(app.server)
        .post(`/employees/${employeeId}/salary-structures`)
        .set("Authorization", authorization)
        .send({
          sourceTemplateId: templateId,
          currencyCode: "USD",
          effectiveFrom: "2026-01-01",
          components: [
            { componentId: basic.id, value: "3000", sortOrder: 1 },
            { componentId: hraId, value: "25", sortOrder: 2 },
          ],
        })
        .expect(201);
      expect(initialRes.body.data.totals.gross).toBe("3750.00");

      await request(app.server)
        .patch(`/salary-templates/${templateId}`)
        .set("Authorization", authorization)
        .send({
          components: [
            { componentId: basic.id, value: "9000", sortOrder: 1 },
            { componentId: hraId, value: "50", sortOrder: 2 },
          ],
        })
        .expect(200);

      const snapshotAfterMasterEdit = await request(app.server)
        .get(`/salary-structures/${initialRes.body.data.id}`)
        .set("Authorization", authorization)
        .expect(200);
      expect(snapshotAfterMasterEdit.body.data.totals.gross).toBe("3750.00");

      await request(app.server)
        .post(`/employees/${employeeId}/salary-structures`)
        .set("Authorization", authorization)
        .send({
          currencyCode: "USD",
          effectiveFrom: "2026-05-01",
          components: [
            { componentId: basic.id, value: "4000", sortOrder: 1 },
            { componentId: hraId, value: "25", sortOrder: 2 },
          ],
        })
        .expect(201);

      await transaction.payrollRecord.create({
        data: {
          employeeId,
          employmentPeriodId: periodId,
          salaryStructureId: initialRes.body.data.id,
          periodYear: 2026,
          periodMonth: 1,
          paydayDay: 5,
          paydayDate: new Date("2026-02-05T00:00:00.000Z"),
          status: "FINALIZED",
          employeeCodeSnapshot: `EMP-SS-${suffix}`,
          employeeNameSnapshot: "Structure Owner",
          countrySnapshot: "USA",
          departmentSnapshot: "Engineering",
          jobTitleSnapshot: "Engineer",
          employmentTypeSnapshot: "FULL_TIME",
          eligibleDays: 31,
          unpaidLeaveDays: 0,
          paidDays: 31,
          calendarDaysInMonth: 31,
          currencyCode: "USD",
          appliedFxRate: "1",
          grossAmount: "3750",
          deductionsAmount: "0",
          netAmount: "3750",
          employerContributionsAmount: "0",
          ctcAmount: "3750",
          grossUsd: "3750",
          deductionsUsd: "0",
          netUsd: "3750",
          employerContributionsUsd: "0",
          ctcUsd: "3750",
          calculatedAt: new Date("2026-02-01T00:00:00.000Z"),
          finalizedAt: new Date("2026-02-01T00:00:00.000Z"),
        },
      });

      const backdatedRes = await request(app.server)
        .post(`/employees/${employeeId}/salary-structures`)
        .set("Authorization", authorization)
        .send({
          currencyCode: "USD",
          effectiveFrom: "2026-02-01",
          components: [{ componentId: basic.id, value: "3500", sortOrder: 1 }],
        })
        .expect(201);

      await request(app.server)
        .patch(`/salary-structures/${initialRes.body.data.id}`)
        .set("Authorization", authorization)
        .send({
          components: [{ componentId: basic.id, value: "3900", sortOrder: 1 }],
        })
        .expect(409);

      const editedFeb = await request(app.server)
        .patch(`/salary-structures/${backdatedRes.body.data.id}`)
        .set("Authorization", authorization)
        .send({
          currencyCode: "USD",
          components: [{ componentId: basic.id, value: "3800", sortOrder: 1 }],
        })
        .expect(200);
      expect(editedFeb.body.data.effectiveFrom).toBe("2026-02-01");
      expect(editedFeb.body.data.effectiveTo).toBe("2026-04-30");
      expect(editedFeb.body.data.totals.gross).toBe("3800.00");

      const febApplicable = await request(app.server)
        .get(`/employees/${employeeId}/salary-structures/applicable?asOf=2026-02-15`)
        .set("Authorization", authorization)
        .expect(200);
      expect(febApplicable.body.data.totals.gross).toBe("3800.00");

      await request(app.server)
        .post(`/employees/${employeeId}/deactivate`)
        .set("Authorization", authorization)
        .send({ lastWorkingDate: "2026-04-15" })
        .expect(200);

      await request(app.server)
        .post(`/employees/${employeeId}/salary-structures`)
        .set("Authorization", authorization)
        .send({
          currencyCode: "USD",
          effectiveFrom: "2026-06-01",
          components: [{ componentId: basic.id, value: "5000" }],
        })
        .expect(409);

      const allIncludingInvalidated = await request(app.server)
        .get(`/employees/${employeeId}/salary-structures?includeInvalidated=true`)
        .set("Authorization", authorization)
        .expect(200);
      expect(
        allIncludingInvalidated.body.data.filter((s: { status: string }) => s.status === "INVALIDATED"),
      ).toHaveLength(2);

      await request(app.server)
        .post(`/employees/${employeeId}/reactivate`)
        .set("Authorization", authorization)
        .send({ joiningDate: "2026-06-01" })
        .expect(200);

      const rehiredStructure = await request(app.server)
        .post(`/employees/${employeeId}/salary-structures`)
        .set("Authorization", authorization)
        .send({
          currencyCode: "USD",
          effectiveFrom: "2026-06-01",
          components: [{ componentId: basic.id, value: "5000" }],
        })
        .expect(201);
      expect(rehiredStructure.body.data.totals.gross).toBe("5000.00");
    } finally {
      await app.close();
    }
  });
});

it("enforces PostgreSQL non-overlapping salary structure exclusion constraint (AC-04.3, PD-02)", async () => {
  await withDatabaseTransaction(async (transaction) => {
    await seedCurrencies(transaction);
    const suffix = randomUUID().slice(0, 6).toUpperCase();
    const employee = await transaction.employee.create({
      data: {
        employeeCode: `EMP-EXCL-${suffix}`,
        email: `excl-${suffix.toLowerCase()}@acme.test`,
        fullName: "Overlap Guard",
        country: "USA",
        department: "Ops",
        jobTitle: "Ops",
        employmentType: "FULL_TIME",
        employmentPeriods: { create: { startDate: new Date("2026-01-01T00:00:00.000Z") } },
      },
      include: { employmentPeriods: true },
    });

    await transaction.salaryStructure.create({
      data: {
        employeeId: employee.id,
        employmentPeriodId: employee.employmentPeriods[0].id,
        currencyCode: "USD",
        effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
        effectiveTo: new Date("2026-04-30T00:00:00.000Z"),
        status: "ACTIVE",
      },
    });

    await expect(
      transaction.salaryStructure.create({
        data: {
          employeeId: employee.id,
          employmentPeriodId: employee.employmentPeriods[0].id,
          currencyCode: "USD",
          effectiveFrom: new Date("2026-04-01T00:00:00.000Z"),
          status: "ACTIVE",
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
  const rollback = new Error("Rollback synthetic salary structure fixtures");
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
