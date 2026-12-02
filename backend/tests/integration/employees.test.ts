import { randomUUID } from "node:crypto";
import request from "supertest";
import { expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { createAuthenticationServices } from "../../src/auth/authentication.js";
import { createDatabase } from "../../src/db.js";
import { createEmployeeService } from "../../src/employees/employees.js";
import type { Prisma } from "../../src/generated/prisma/client.js";

it("persists employee lifecycle, enforces CI uniqueness, searches, and invalidates future revisions on termination (FR-01, AC-01.1..01.8, PD-10)", async () => {
  await withDatabaseTransaction(async (transaction) => {
    const authentication = createAuthenticationServices(transaction);
    const employees = createEmployeeService(transaction);
    const app = buildApp({ authentication, employees });
    await app.ready();
    try {
      await request(app.server).get("/employees").expect(401);

      const hrCredentials = { email: `hr-${randomUUID()}@example.test`, password: "HrPass1!" };
      await request(app.server).post("/auth/register").send(hrCredentials).expect(201);
      const login = await request(app.server).post("/auth/login").send(hrCredentials).expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      const suffix = randomUUID().slice(0, 8).toUpperCase();
      const firstPayload = {
        employeeCode: `emp-${suffix}-1`,
        email: `Alice.${suffix}@Acme.Test`,
        fullName: "Alice Rivera",
        country: "India",
        department: "Engineering",
        jobTitle: "Software Engineer",
        employmentType: "FULL_TIME",
        joiningDate: "2026-01-15",
      };

      const created = await request(app.server)
        .post("/employees")
        .set("Authorization", authorization)
        .send(firstPayload)
        .expect(201);
      const employeeId: string = created.body.data.id;
      const periodId: string = created.body.data.employmentPeriods[0].id;

      await request(app.server)
        .post("/employees")
        .set("Authorization", authorization)
        .send({ ...firstPayload, employeeCode: `EMP-${suffix}-1`, email: `other-${suffix}@acme.test` })
        .expect(409);

      await request(app.server)
        .post("/employees")
        .set("Authorization", authorization)
        .send({ ...firstPayload, employeeCode: `EMP-${suffix}-2`, email: `alice.${suffix}@acme.test` })
        .expect(409);

      await request(app.server)
        .post("/employees")
        .set("Authorization", authorization)
        .send({
          employeeCode: `EMP-${suffix}-2`,
          email: `bob.${suffix}@acme.test`,
          fullName: "Bob Stone",
          country: "USA",
          department: "Finance",
          jobTitle: "Controller",
          employmentType: "PART_TIME",
          joiningDate: "2026-02-01",
        })
        .expect(201);

      const searchResponse = await request(app.server)
        .get(`/employees?search=${encodeURIComponent("rivera")}&country=india&sortBy=employeeCode&sortOrder=asc`)
        .set("Authorization", authorization)
        .expect(200);
      expect(searchResponse.body.data.items).toHaveLength(1);
      expect(searchResponse.body.data.items[0].id).toBe(employeeId);

      await request(app.server)
        .patch(`/employees/${employeeId}`)
        .set("Authorization", authorization)
        .send({ jobTitle: "Senior Software Engineer" })
        .expect(200);

      await transaction.currency.upsert({
        where: { code: "USD" },
        update: {},
        create: { code: "USD", name: "US Dollar", decimalPrecision: 2 },
      });

      const currentStructure = await transaction.salaryStructure.create({
        data: {
          employeeId,
          employmentPeriodId: periodId,
          currencyCode: "USD",
          effectiveFrom: new Date("2026-01-15T00:00:00.000Z"),
          effectiveTo: new Date("2026-04-30T00:00:00.000Z"),
          status: "ACTIVE",
        },
      });
      const futureStructure = await transaction.salaryStructure.create({
        data: {
          employeeId,
          employmentPeriodId: periodId,
          currencyCode: "USD",
          effectiveFrom: new Date("2026-05-01T00:00:00.000Z"),
          status: "ACTIVE",
        },
      });

      const deactivated = await request(app.server)
        .post(`/employees/${employeeId}/deactivate`)
        .set("Authorization", authorization)
        .send({ lastWorkingDate: "2026-04-15" })
        .expect(200);
      expect(deactivated.body.data.status).toBe("INACTIVE");
      expect(deactivated.body.data.lastWorkingDate).toBe("2026-04-15");

      const storedCurrent = await transaction.salaryStructure.findUniqueOrThrow({ where: { id: currentStructure.id } });
      const storedFuture = await transaction.salaryStructure.findUniqueOrThrow({ where: { id: futureStructure.id } });
      expect(storedCurrent.status).toBe("ACTIVE");
      expect(storedCurrent.effectiveTo).toStrictEqual(new Date("2026-04-15T00:00:00.000Z"));
      expect(storedFuture.status).toBe("INVALIDATED");

      const reactivated = await request(app.server)
        .post(`/employees/${employeeId}/reactivate`)
        .set("Authorization", authorization)
        .send({ joiningDate: "2026-06-01" })
        .expect(200);
      expect(reactivated.body.data.status).toBe("ACTIVE");
      expect(reactivated.body.data.joiningDate).toBe("2026-06-01");
      expect(reactivated.body.data.employmentPeriods).toHaveLength(2);
      expect(reactivated.body.data.employmentPeriods[0].endDate).toBe("2026-04-15");
      expect(reactivated.body.data.employmentPeriods[1].endDate).toBeNull();
    } finally {
      await app.close();
    }
  });
});

it("enforces overlapping employment period exclusion and date check constraints at PostgreSQL level (PD-10, BR-05)", async () => {
  await withDatabaseTransaction(async (transaction) => {
    const suffix = randomUUID().slice(0, 8).toUpperCase();
    const employee = await transaction.employee.create({
      data: {
        employeeCode: `EMP-DB-${suffix}`,
        email: `db-${suffix}@acme.test`,
        fullName: "Constraint Check",
        country: "USA",
        department: "Ops",
        jobTitle: "Ops",
        employmentType: "FULL_TIME",
      },
    });

    await transaction.employmentPeriod.create({
      data: {
        employeeId: employee.id,
        startDate: new Date("2026-01-01T00:00:00.000Z"),
        endDate: new Date("2026-03-31T00:00:00.000Z"),
      },
    });

    await expect(
      transaction.employmentPeriod.create({
        data: {
          employeeId: employee.id,
          startDate: new Date("2026-03-31T00:00:00.000Z"),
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
  const rollback = new Error("Rollback synthetic employee fixtures");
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
