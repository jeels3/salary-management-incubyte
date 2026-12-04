import { randomUUID } from "node:crypto";
import request from "supertest";
import { expect, it } from "vitest";
import { seedCurrencies } from "../../prisma/seed.js";
import { buildApp } from "../../src/app.js";
import { createAuthenticationServices } from "../../src/auth/authentication.js";
import { createDatabase } from "../../src/db.js";
import { createEmployeeService } from "../../src/employees/employees.js";
import { createFxService } from "../../src/fx/fx.js";
import type { Prisma } from "../../src/generated/prisma/client.js";
import { createPayrollService } from "../../src/payroll/payroll.js";
import { PrismaPayrollRepository } from "../../src/payroll/infrastructure/prisma-payroll.repository.js";
import { createSalaryComponentService } from "../../src/salary-components/salary-components.js";
import { createSalaryStructureService } from "../../src/salary-structures/salary-structures.js";
import { InMemoryPayrollQueue } from "../support/payroll.js";

function createQueuedPayroll(database: Parameters<typeof createPayrollService>[0]) {
  const queue = new InMemoryPayrollQueue(true);
  const service = createPayrollService(database, { queue });
  queue.bindService(service);
  return service;
}

it("pages targeted payroll contexts by immutable employee ID without omissions or duplicates", async () => {
  await withDatabaseTransaction(async (transaction) => {
    const suffix = randomUUID().slice(0, 8);
    const employees = Array.from({ length: 5 }, (_, index) => ({
      id: randomUUID(), employeeCode: `BATCH-${suffix}-${index}`,
      email: `batch-${suffix}-${index}@example.test`, fullName: `Batch Employee ${index}`,
      country: "United States", department: "Engineering", jobTitle: "Engineer",
      employmentType: "FULL_TIME" as const,
    }));
    await transaction.employee.createMany({ data: employees });
    await transaction.employmentPeriod.createMany({ data: employees.map((employee, index) => ({
      employeeId: employee.id,
      startDate: new Date(index === 4 ? "2026-05-01T00:00:00.000Z" : "2026-04-01T00:00:00.000Z"),
    })) });
    const repository = new PrismaPayrollRepository(transaction);
    const employeeIds = employees.map((employee) => employee.id).sort();
    const first = await repository.findEligibleContextsForPeriod("2026-04-01", "2026-04-30", {
      employeeIds, limit: 2,
    });
    const second = await repository.findEligibleContextsForPeriod("2026-04-01", "2026-04-30", {
      employeeIds, limit: 2, afterEmployeeId: first[1]!.employee.id,
    });
    const third = await repository.findEligibleContextsForPeriod("2026-04-01", "2026-04-30", {
      employeeIds, limit: 2, afterEmployeeId: second[1]!.employee.id,
    });
    const contexts = [...first, ...second, ...third];

    expect([first.length, second.length, third.length]).toEqual([2, 2, 1]);
    expect(contexts.map((context) => context.employee.id)).toEqual(employeeIds);
    expect(contexts.find((context) => context.employee.id === employees[4]!.id)?.employmentPeriod).toBeNull();
    expect(await repository.findEligibleContextsForPeriod("2026-04-01", "2026-04-30", {
      employeeIds, limit: 2, afterEmployeeId: third[0]!.employee.id,
    })).toEqual([]);
    expect(await repository.findContextByEmployeeAndPeriod(employees[0]!.id, "2026-04-01", "2026-04-30"))
      .toMatchObject({ employee: { id: employees[0]!.id }, employmentPeriod: { startDate: "2026-04-01" } });
  });
});

it("persists monthly payroll drafts, proration, FX rates, finalization immutability, and blocks backdated FR-04 revisions (FR-06, AC-06.1..06.16)", async () => {
  await withDatabaseTransaction(async (transaction) => {
    await seedCurrencies(transaction);
    const app = buildApp({
      authentication: createAuthenticationServices(transaction),
      employees: createEmployeeService(transaction),
      salaryComponents: createSalaryComponentService(transaction),
      salaryStructures: createSalaryStructureService(transaction),
      fx: createFxService(transaction),
      payroll: createQueuedPayroll(transaction),
    });
    await app.ready();
    try {
      const hrCredentials = { email: `hr-${randomUUID()}@example.test`, password: "HrPass1!" };
      await request(app.server).post("/auth/register").send(hrCredentials).expect(201);
      const login = await request(app.server).post("/auth/login").send(hrCredentials).expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      const suffix = randomUUID().slice(0, 6).toUpperCase();
      const basic = await request(app.server)
        .post("/salary-components")
        .set("Authorization", authorization)
        .send({
          code: `BASIC_${suffix}`,
          name: "Basic Salary",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          defaultValue: "4000.00",
          defaultCurrencyCode: "USD",
          isProratable: true,
        })
        .expect(201);

      const joiner = await request(app.server)
        .post("/employees")
        .set("Authorization", authorization)
        .send({
          employeeCode: `EMP-P1-${suffix}`,
          email: `p1-${suffix.toLowerCase()}@acme.test`,
          fullName: "April Mid Joiner",
          country: "United States",
          department: "Engineering",
          jobTitle: "Engineer",
          employmentType: "FULL_TIME",
          joiningDate: "2026-04-16",
        })
        .expect(201);

      const futureEmp = await request(app.server)
        .post("/employees")
        .set("Authorization", authorization)
        .send({
          employeeCode: `EMP-P2-${suffix}`,
          email: `p2-${suffix.toLowerCase()}@acme.test`,
          fullName: "May Joiner",
          country: "United States",
          department: "Engineering",
          jobTitle: "Engineer",
          employmentType: "FULL_TIME",
          joiningDate: "2026-05-01",
        })
        .expect(201);

      await transaction.salaryStructure.create({
        data: {
          employeeId: joiner.body.data.id,
          employmentPeriodId: joiner.body.data.employmentPeriods[0].id,
          currencyCode: "USD",
          effectiveFrom: new Date("2026-04-16T00:00:00.000Z"),
          components: {
            create: [
              {
                componentId: basic.body.data.id,
                componentCode: "BASIC",
                componentName: "Basic Salary",
                category: "EARNING",
                calculationType: "FIXED",
                percentageBasis: null,
                isProratable: true,
                value: "4000.00",
                sortOrder: 0,
              },
              {
                componentCode: `BONUS_${suffix}`,
                componentName: "Retention Bonus",
                category: "EARNING",
                calculationType: "PERCENTAGE",
                percentageBasis: "BASIC",
                isProratable: false,
                value: "10",
                sortOrder: 1,
              },
            ],
          },
        },
      });

      const fullEmp = await request(app.server)
        .post("/employees")
        .set("Authorization", authorization)
        .send({
          employeeCode: `EMP-P3-${suffix}`,
          email: `p3-${suffix.toLowerCase()}@acme.test`,
          fullName: "Full Month User",
          country: "United States",
          department: "Finance",
          jobTitle: "Analyst",
          employmentType: "FULL_TIME",
          joiningDate: "2026-03-01",
        })
        .expect(201);

      await transaction.salaryStructure.create({
        data: {
          employeeId: fullEmp.body.data.id,
          employmentPeriodId: fullEmp.body.data.employmentPeriods[0].id,
          currencyCode: "USD",
          effectiveFrom: new Date("2026-03-01T00:00:00.000Z"),
          components: {
            create: [
              {
                componentId: basic.body.data.id,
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

      const genRunRes = await request(app.server)
        .post("/payroll/generate")
        .set("Authorization", authorization)
        .send({
          periodYear: 2026,
          periodMonth: 4,
          paydayDay: 5,
          employeeIds: [joiner.body.data.id, fullEmp.body.data.id, futureEmp.body.data.id],
        })
        .expect(202);

      const generated = await request(app.server)
        .get(`/payroll/runs/${genRunRes.body.data.id}`)
        .set("Authorization", authorization)
        .expect(200);
      expect(generated.body.data.status).toBe("COMPLETED");
      expect(generated.body.data.createdCount).toBe(2);
      expect(generated.body.data.skippedCount).toBe(1);
      expect(generated.body.data.skipped[0]).toMatchObject({
        employeeId: futureEmp.body.data.id,
        reason: "NO_ELIGIBLE_DAYS",
      });
      expect(generated.body.data.skipped[0].detail).toBeTruthy();

      const [joinerList, fullList] = await Promise.all([
        request(app.server)
          .get(`/payroll?periodYear=2026&periodMonth=4&employeeId=${joiner.body.data.id}`)
          .set("Authorization", authorization)
          .expect(200),
        request(app.server)
          .get(`/payroll?periodYear=2026&periodMonth=4&employeeId=${fullEmp.body.data.id}`)
          .set("Authorization", authorization)
          .expect(200),
      ]);
      const draft = joinerList.body.data.items[0];
      const fullDraft = fullList.body.data.items[0];
      expect(draft.eligibleDays).toBe(15);
      expect(draft.calendarDaysInMonth).toBe(30);
      expect(Number(draft.grossAmount)).toBe(2400);
      expect(Number(draft.netAmount)).toBe(2400);
      expect(fullDraft.eligibleDays).toBe(30);
      expect(Number(fullDraft.grossAmount)).toBe(3000);

      const finalized = await request(app.server)
        .post(`/payroll/${draft.id}/finalize`)
        .set("Authorization", authorization)
        .expect(200);
      expect(finalized.body.data.status).toBe("FINALIZED");

      await request(app.server)
        .post(`/payroll/${fullDraft.id}/finalize`)
        .set("Authorization", authorization)
        .expect(200);

      await request(app.server)
        .post(`/payroll/${draft.id}/recalculate`)
        .set("Authorization", authorization)
        .expect(409);

      const backdateRevision = await request(app.server)
        .post(`/employees/${fullEmp.body.data.id}/salary-structures`)
        .set("Authorization", authorization)
        .send({
          currencyCode: "USD",
          effectiveFrom: "2026-04-01",
          components: [{ componentId: basic.body.data.id, value: "5000.00" }],
        });
      expect(backdateRevision.status).toBe(409);
      expect(backdateRevision.body.error.code).toBe("FINALIZED_PERIOD_CONFLICT");
    } finally {
      await app.close();
    }
  });
});

it("persists unpaid leave half-days, applies deduction during batch generation, recalculates drafts, and blocks finalized edits", async () => {
  await withDatabaseTransaction(async (transaction) => {
    await seedCurrencies(transaction);
    const app = buildApp({
      authentication: createAuthenticationServices(transaction),
      employees: createEmployeeService(transaction),
      payroll: createQueuedPayroll(transaction),
    });
    await app.ready();
    try {
      const hrCredentials = { email: `hr-ul-${randomUUID()}@example.test`, password: "HrPass1!" };
      await request(app.server).post("/auth/register").send(hrCredentials).expect(201);
      const login = await request(app.server).post("/auth/login").send(hrCredentials).expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      const suffix = randomUUID().slice(0, 6).toUpperCase();
      const employeeRes = await request(app.server)
        .post("/employees")
        .set("Authorization", authorization)
        .send({
          employeeCode: `EMP-UL-${suffix}`,
          email: `ul-${suffix.toLowerCase()}@acme.test`,
          fullName: "Leave Employee",
          country: "United States",
          department: "Engineering",
          jobTitle: "Engineer",
          employmentType: "FULL_TIME",
          joiningDate: "2026-04-01",
        })
        .expect(201);
      const employeeId = employeeRes.body.data.id as string;

      const period = await transaction.employmentPeriod.findFirstOrThrow({
        where: { employeeId },
      });

      await transaction.salaryStructure.create({
        data: {
          employeeId,
          employmentPeriodId: period.id,
          currencyCode: "USD",
          effectiveFrom: new Date("2026-04-01T00:00:00.000Z"),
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
              {
                componentCode: "BONUS",
                componentName: "Retention Bonus",
                category: "EARNING",
                calculationType: "FIXED",
                percentageBasis: null,
                isProratable: false,
                value: "500.00",
                sortOrder: 1,
              },
            ],
          },
        },
      });

      const firstLeave = await request(app.server)
        .post(`/employees/${employeeId}/unpaid-leaves`)
        .set("Authorization", authorization)
        .send({ startDate: "2026-04-10", leavePortion: "1", reason: "Family travel" })
        .expect(200);
      expect(firstLeave.body.data[0].leaveDate).toBe("2026-04-10");

      await request(app.server)
        .post(`/employees/${employeeId}/unpaid-leaves`)
        .set("Authorization", authorization)
        .send({ startDate: "2026-04-15", leavePortion: "0.5", reason: "Afternoon off" })
        .expect(200);

      const entriesRes = await request(app.server)
        .get(`/unpaid-leave-entries?employeeId=${employeeId}&periodYear=2026&periodMonth=4`)
        .set("Authorization", authorization)
        .expect(200);
      expect(entriesRes.body.data.items.map((item: { leaveDate: string; leavePortion: string }) => [item.leaveDate, item.leavePortion])).toEqual([
        ["2026-04-10", "1"],
        ["2026-04-15", "0.5"],
      ]);

      await request(app.server)
        .post("/payroll/generate")
        .set("Authorization", authorization)
        .send({ periodYear: 2026, periodMonth: 4, paydayDay: 5, employeeIds: [employeeId] })
        .expect(202);
      const listRes = await request(app.server)
        .get(`/payroll?periodYear=2026&periodMonth=4&employeeId=${employeeId}`)
        .set("Authorization", authorization)
        .expect(200);
      expect(listRes.body.data.items[0]).toMatchObject({
        eligibleDays: 30,
        unpaidLeaveDays: "1.5",
        paidDays: "28.5",
        grossAmount: "3350",
      });
      const payrollId = listRes.body.data.items[0].id as string;

      await request(app.server)
        .post(`/employees/${employeeId}/unpaid-leaves`)
        .set("Authorization", authorization)
        .send({ startDate: "2026-04-20", endDate: "2026-04-21", reason: "Extended leave" })
        .expect(200);

      const updatedDetail = await request(app.server)
        .get(`/payroll/${payrollId}`)
        .set("Authorization", authorization)
        .expect(200);
      expect(updatedDetail.body.data).toMatchObject({
        unpaidLeaveDays: "3.5",
        paidDays: "26.5",
        grossAmount: "3150",
      });

      await request(app.server)
        .delete(`/employees/${employeeId}/unpaid-leave-entries/2026-04-15`)
        .set("Authorization", authorization)
        .expect(200);

      const restoredDetail = await request(app.server)
        .get(`/payroll/${payrollId}`)
        .set("Authorization", authorization)
        .expect(200);
      expect(restoredDetail.body.data).toMatchObject({
        unpaidLeaveDays: "3",
        paidDays: "27",
        grossAmount: "3200",
      });

      await request(app.server)
        .post(`/payroll/${payrollId}/finalize`)
        .set("Authorization", authorization)
        .expect(200);

      await request(app.server)
        .post(`/employees/${employeeId}/unpaid-leaves`)
        .set("Authorization", authorization)
        .send({ startDate: "2026-04-25", leavePortion: "1" })
        .expect(409);
    } finally {
      await app.close();
    }
  });
});

it("keeps a single immutable finalized record when concurrent finalize requests race (AC-06.17)", async () => {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) {
    throw new Error("TEST_DATABASE_URL is required for integration tests");
  }
  const database = createDatabase(connectionString);
  await seedCurrencies(database);
  const app = buildApp({
    authentication: createAuthenticationServices(database),
    employees: createEmployeeService(database),
    payroll: createQueuedPayroll(database),
  });
  await app.ready();

  let hrUserId: string | null = null;
  let employeeId: string | null = null;
  let runId: string | null = null;

  try {
    const hrEmail = `hr-conc-${randomUUID()}@example.test`;
    const reg = await request(app.server).post("/auth/register").send({ email: hrEmail, password: "HrPass1!" }).expect(201);
    hrUserId = reg.body.data.id;
    const login = await request(app.server).post("/auth/login").send({ email: hrEmail, password: "HrPass1!" }).expect(200);
    const authorization = `Bearer ${login.body.data.token}`;

    const suffix = randomUUID().slice(0, 6).toUpperCase();
    const employee = await database.employee.create({
      data: {
        employeeCode: `EMP-CONC-${suffix}`,
        email: `conc-${suffix.toLowerCase()}@acme.test`,
        fullName: "Concurrent User",
        country: "United States",
        department: "Finance",
        jobTitle: "Analyst",
        employmentType: "FULL_TIME",
        employmentPeriods: { create: { startDate: new Date("2026-01-01T00:00:00.000Z") } },
      },
      include: { employmentPeriods: true },
    });
    employeeId = employee.id;

    await database.salaryStructure.create({
      data: {
        employeeId: employee.id,
        employmentPeriodId: employee.employmentPeriods[0].id,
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

    const generated = await request(app.server)
      .post("/payroll/generate")
      .set("Authorization", authorization)
      .send({
        periodYear: 2026,
        periodMonth: 1,
        paydayDay: 5,
        employeeIds: [employee.id],
      })
      .expect(202);
    runId = generated.body.data.id as string;
    const listConc = await request(app.server)
      .get(`/payroll?periodYear=2026&periodMonth=1&employeeId=${employee.id}`)
      .set("Authorization", authorization)
      .expect(200);
    const recordId = listConc.body.data.items[0].id as string;

    const [first, second] = await Promise.all([
      request(app.server).post(`/payroll/${recordId}/finalize`).set("Authorization", authorization),
      request(app.server).post(`/payroll/${recordId}/finalize`).set("Authorization", authorization),
    ]);

    const statuses = [first.status, second.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const rows = await database.payrollRecord.findMany({
      where: { employeeId: employee.id, periodYear: 2026, periodMonth: 1 },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe("FINALIZED");
  } finally {
    if (runId) {
      await database.payrollRun.deleteMany({ where: { id: runId } });
    }
    if (employeeId) {
      await database.payrollRecord.deleteMany({ where: { employeeId } });
      await database.salaryStructure.deleteMany({ where: { employeeId } });
      await database.employmentPeriod.deleteMany({ where: { employeeId } });
      await database.employee.deleteMany({ where: { id: employeeId } });
    }
    if (hrUserId) {
      await database.session.deleteMany({ where: { userId: hrUserId } });
      await database.hrUser.deleteMany({ where: { id: hrUserId } });
    }
    await app.close();
    await database.$disconnect();
  }
});

it("serves finalized salary slip JSON and PDF from PostgreSQL snapshots and blocks unfinalized/unpaid months", async () => {
  await withDatabaseTransaction(async (transaction) => {
    await seedCurrencies(transaction);
    const app = buildApp({
      authentication: createAuthenticationServices(transaction),
      employees: createEmployeeService(transaction),
      salaryComponents: createSalaryComponentService(transaction),
      salaryStructures: createSalaryStructureService(transaction),
      fx: createFxService(transaction),
      payroll: createQueuedPayroll(transaction),
    });
    await app.ready();
    try {
      const hrCredentials = { email: `hr-slip-${randomUUID()}@example.test`, password: "HrPass1!" };
      await request(app.server).post("/auth/register").send(hrCredentials).expect(201);
      const login = await request(app.server).post("/auth/login").send(hrCredentials).expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      const suffix = randomUUID().slice(0, 6).toUpperCase();
      const empRes = await request(app.server)
        .post("/employees")
        .set("Authorization", authorization)
        .send({
          employeeCode: `EMP-SLIP-${suffix}`,
          email: `slip-${suffix.toLowerCase()}@acme.test`,
          fullName: "Neha Kulkarni",
          country: "India",
          department: "Engineering",
          jobTitle: "Staff Engineer",
          employmentType: "FULL_TIME",
          joiningDate: "2026-04-01",
        })
        .expect(201);
      const employeeId = empRes.body.data.id as string;

      await transaction.salaryStructure.create({
        data: {
          employeeId,
          employmentPeriodId: empRes.body.data.employmentPeriods[0].id,
          currencyCode: "USD",
          effectiveFrom: new Date("2026-04-01T00:00:00.000Z"),
          components: {
            create: [
              {
                componentCode: "BASIC",
                componentName: "Basic Salary",
                category: "EARNING",
                calculationType: "FIXED",
                percentageBasis: null,
                isProratable: true,
                value: "5000.00",
                sortOrder: 0,
              },
              {
                componentCode: "TAX",
                componentName: "Withholding Tax",
                category: "DEDUCTION",
                calculationType: "PERCENTAGE",
                percentageBasis: "GROSS",
                isProratable: false,
                value: "10",
                sortOrder: 1,
              },
            ],
          },
        },
      });

      await request(app.server)
        .post("/payroll/generate")
        .set("Authorization", authorization)
        .send({ periodYear: 2026, periodMonth: 4, paydayDay: 5, employeeIds: [employeeId] })
        .expect(202);
      const slipListRes = await request(app.server)
        .get(`/payroll?periodYear=2026&periodMonth=4&employeeId=${employeeId}`)
        .set("Authorization", authorization)
        .expect(200);
      const recordId = slipListRes.body.data.items[0].id as string;

      await request(app.server)
        .get(`/employees/${employeeId}/salary-slips/2026/4`)
        .set("Authorization", authorization)
        .expect(409);

      await request(app.server)
        .get(`/employees/${employeeId}/salary-slips/2026/5`)
        .set("Authorization", authorization)
        .expect(404);

      await request(app.server)
        .post(`/payroll/${recordId}/finalize`)
        .set("Authorization", authorization)
        .expect(200);

      await transaction.employee.update({
        where: { id: employeeId },
        data: { department: "Platform" },
      });

      const slipRes = await request(app.server)
        .get(`/employees/${employeeId}/salary-slips/2026/4`)
        .set("Authorization", authorization)
        .expect(200);
      expect(slipRes.body.data.employee.department).toBe("Engineering");
      expect(Number(slipRes.body.data.totals.grossAmount)).toBe(5000);
      expect(Number(slipRes.body.data.totals.deductionsAmount)).toBe(500);
      expect(Number(slipRes.body.data.totals.netAmount)).toBe(4500);

      const pdfRes = await request(app.server)
        .get(`/employees/${employeeId}/salary-slips/2026/4/pdf`)
        .set("Authorization", authorization)
        .buffer(true)
        .parse((res, callback) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk: Buffer) => chunks.push(chunk));
          res.on("end", () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(pdfRes.headers["content-type"]).toContain("application/pdf");
      expect((pdfRes.body as Buffer).subarray(0, 5).toString("ascii")).toBe("%PDF-");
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
  const rollback = new Error("Rollback synthetic payroll fixtures");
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
