import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { PayrollService } from "../../src/payroll/application/payroll.service.js";
import { createTestAuthentication } from "../support/authentication.js";
import {
  InMemoryPayrollQueue,
  InMemoryPayrollRepository,
  InMemoryPayrollRunRepository,
} from "../support/payroll.js";

function createTestPayroll(repository: InMemoryPayrollRepository, now: () => Date) {
  const runRepository = new InMemoryPayrollRunRepository();
  const queue = new InMemoryPayrollQueue(true);
  const payroll = new PayrollService(repository, now, undefined, runRepository, queue);
  queue.bindService(payroll);
  return payroll;
}

describe("Monthly payroll and proration API (FR-06, AC-06.1..06.17)", () => {
  it("protects /payroll and supports manual draft generation, recalculation, finalization, and immutability", async () => {
    const { authentication } = createTestAuthentication();
    const repository = new InMemoryPayrollRepository();
    const payroll = createTestPayroll(repository, () => new Date("2026-05-01T10:00:00.000Z"));

    repository.contexts.push({
      employee: {
        id: "11111111-1111-4111-8111-111111111111",
        employeeCode: "EMP-001",
        fullName: "Asha Rao",
        country: "India",
        department: "Engineering",
        jobTitle: "Senior Engineer",
        employmentType: "FULL_TIME",
      },
      employmentPeriod: {
        id: "22222222-2222-4222-8222-222222222222",
        startDate: "2026-04-16",
        endDate: null,
      },
      salaryStructure: {
        id: "33333333-3333-4333-8333-333333333333",
        currencyCode: "INR",
        currencyPrecision: 2,
        components: [
          {
            code: "BASIC",
            name: "Basic Salary",
            category: "EARNING",
            calculationType: "FIXED",
            percentageBasis: null,
            isProratable: true,
            value: "170000.00",
            sortOrder: 0,
          },
        ],
      },
    });
    repository.rates.set("INR", [{ id: "44444444-4444-4444-8444-444444444444", effectiveDate: "2026-04-30", ratePerUsd: "85" }]);

    const app = buildApp({ authentication, payroll });
    await app.ready();
    try {
      await request(app.server).get("/payroll").expect(401);

      await request(app.server)
        .post("/auth/register")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(201);
      const login = await request(app.server)
        .post("/auth/login")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      await request(app.server)
        .post("/payroll/generate")
        .set("Authorization", authorization)
        .send({ periodYear: 2026, periodMonth: 4, paydayDay: 29 })
        .expect(400);

      const firstRunRes = await request(app.server)
        .post("/payroll/generate")
        .set("Authorization", authorization)
        .send({ periodYear: 2026, periodMonth: 4, paydayDay: 5 })
        .expect(202);

      const firstRun = await request(app.server)
        .get(`/payroll/runs/${firstRunRes.body.data.id}`)
        .set("Authorization", authorization)
        .expect(200);
      expect(firstRun.body.data.status).toBe("COMPLETED");
      expect(firstRun.body.data.createdCount).toBe(1);
      expect(firstRun.body.data.paydayDate).toBe("2026-05-05");

      const listAfterFirst = await request(app.server)
        .get("/payroll?periodYear=2026&periodMonth=4")
        .set("Authorization", authorization)
        .expect(200);
      expect(listAfterFirst.body.data.items[0].eligibleDays).toBe(15);
      expect(listAfterFirst.body.data.items[0].grossAmount).toBe("85000.00");
      expect(listAfterFirst.body.data.items[0].grossUsd).toBe("1000.00");
      expect(listAfterFirst.body.data.items[0].status).toBe("DRAFT");

      const recordId = listAfterFirst.body.data.items[0].id as string;

      const retryRunRes = await request(app.server)
        .post("/payroll/generate")
        .set("Authorization", authorization)
        .send({ periodYear: 2026, periodMonth: 4, paydayDay: 5 })
        .expect(202);
      const retryRun = await request(app.server)
        .get(`/payroll/runs/${retryRunRes.body.data.id}`)
        .set("Authorization", authorization)
        .expect(200);
      expect(retryRun.body.data.createdCount).toBe(0);
      expect(retryRun.body.data.recalculatedCount).toBe(1);

      const finalized = await request(app.server)
        .post(`/payroll/${recordId}/finalize`)
        .set("Authorization", authorization)
        .expect(200);
      expect(finalized.body.data.status).toBe("FINALIZED");

      await request(app.server)
        .post(`/payroll/${recordId}/recalculate`)
        .set("Authorization", authorization)
        .expect(409);

      await request(app.server)
        .patch(`/payroll/${recordId}`)
        .set("Authorization", authorization)
        .send({ paydayDay: 10 })
        .expect(409);

      const secondFinalize = await request(app.server)
        .post(`/payroll/${recordId}/finalize`)
        .set("Authorization", authorization)
        .expect(409);
      expect(secondFinalize.body.error.code).toBe("PAYROLL_ALREADY_FINALIZED");

      const retryAfterFinalizeRes = await request(app.server)
        .post("/payroll/generate")
        .set("Authorization", authorization)
        .send({ periodYear: 2026, periodMonth: 4, paydayDay: 5 })
        .expect(202);
      const retryAfterFinalize = await request(app.server)
        .get(`/payroll/runs/${retryAfterFinalizeRes.body.data.id}`)
        .set("Authorization", authorization)
        .expect(200);
      expect(retryAfterFinalize.body.data.skippedCount).toBe(1);
      expect(retryAfterFinalize.body.data.skipped[0]).toMatchObject({
        employeeCode: "EMP-001",
        employeeName: "Asha Rao",
        reason: "ALREADY_FINALIZED",
      });

      const runsList = await request(app.server)
        .get("/payroll/runs?periodYear=2026&periodMonth=4")
        .set("Authorization", authorization)
        .expect(200);
      expect(runsList.body.data.total).toBe(3);
    } finally {
      await app.close();
    }
  });

  it("returns projected or scheduled next salary with full component breakdown via GET /employees/:employeeId/next-salary", async () => {
    const { authentication } = createTestAuthentication();
    const repository = new InMemoryPayrollRepository();
    let currentNow = new Date("2026-05-01T10:00:00.000Z");
    const payroll = createTestPayroll(repository, () => currentNow);
    const employeeId = "11111111-1111-4111-8111-111111111111";

    repository.contexts.push({
      employee: {
        id: employeeId,
        employeeCode: "EMP-001",
        fullName: "Asha Rao",
        country: "India",
        department: "Engineering",
        jobTitle: "Senior Engineer",
        employmentType: "FULL_TIME",
      },
      employmentPeriod: {
        id: "22222222-2222-4222-8222-222222222222",
        startDate: "2026-04-16",
        endDate: null,
      },
      salaryStructure: {
        id: "33333333-3333-4333-8333-333333333333",
        currencyCode: "INR",
        currencyPrecision: 2,
        components: [
          {
            code: "BASIC",
            name: "Basic Salary",
            category: "EARNING",
            calculationType: "FIXED",
            percentageBasis: null,
            isProratable: true,
            value: "170000.00",
            sortOrder: 0,
          },
          {
            code: "HRA",
            name: "House Rent Allowance",
            category: "EARNING",
            calculationType: "PERCENTAGE",
            percentageBasis: "BASIC",
            isProratable: true,
            value: "20",
            sortOrder: 1,
          },
        ],
      },
    });
    repository.rates.set("INR", [{ id: "44444444-4444-4444-8444-444444444444", effectiveDate: "2026-04-30", ratePerUsd: "85" }]);

    const app = buildApp({ authentication, payroll });
    await app.ready();
    try {
      await request(app.server).get(`/employees/${employeeId}/next-salary`).expect(401);

      await request(app.server)
        .post("/auth/register")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(201);
      const login = await request(app.server)
        .post("/auth/login")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      await request(app.server)
        .get("/employees/00000000-0000-4000-8000-000000000099/next-salary")
        .set("Authorization", authorization)
        .expect(404);

      const projected = await request(app.server)
        .get(`/employees/${employeeId}/next-salary`)
        .set("Authorization", authorization)
        .expect(200);
      expect(projected.body.data).toMatchObject({
        availability: "PROJECTED",
        source: "PROJECTED",
        periodYear: 2026,
        periodMonth: 4,
        paydayDate: null,
        paydayWindowStart: "2026-05-01",
        paydayWindowEnd: "2026-05-28",
        eligibleDays: 15,
        calendarDaysInMonth: 30,
        currencyCode: "INR",
        grossAmount: "102000.00",
        netAmount: "102000.00",
      });
      expect(projected.body.data.components).toHaveLength(2);
      expect(projected.body.data.components[1]).toMatchObject({
        componentCode: "HRA",
        calculatedAmount: "17000.00",
      });

      await request(app.server)
        .post("/payroll/generate")
        .set("Authorization", authorization)
        .send({ periodYear: 2026, periodMonth: 4, paydayDay: 5 })
        .expect(202);
      const listAfterGen = await request(app.server)
        .get("/payroll?periodYear=2026&periodMonth=4")
        .set("Authorization", authorization)
        .expect(200);
      const recordId = listAfterGen.body.data.items[0].id as string;

      const scheduledDraft = await request(app.server)
        .get(`/employees/${employeeId}/next-salary`)
        .set("Authorization", authorization)
        .expect(200);
      expect(scheduledDraft.body.data).toMatchObject({
        availability: "SCHEDULED",
        source: "PAYROLL_RECORD",
        payrollRecordId: recordId,
        payrollStatus: "DRAFT",
        periodYear: 2026,
        periodMonth: 4,
        paydayDate: "2026-05-05",
        grossAmount: "102000.00",
      });

      await request(app.server)
        .post(`/payroll/${recordId}/finalize`)
        .set("Authorization", authorization)
        .expect(200);

      const scheduledFinalized = await request(app.server)
        .get(`/employees/${employeeId}/next-salary`)
        .set("Authorization", authorization)
        .expect(200);
      expect(scheduledFinalized.body.data).toMatchObject({
        availability: "SCHEDULED",
        source: "PAYROLL_RECORD",
        payrollStatus: "FINALIZED",
        paydayDate: "2026-05-05",
      });

      currentNow = new Date("2026-05-06T10:00:00.000Z");
      const mayProjected = await request(app.server)
        .get(`/employees/${employeeId}/next-salary`)
        .set("Authorization", authorization)
        .expect(200);
      expect(mayProjected.body.data).toMatchObject({
        availability: "PROJECTED",
        periodYear: 2026,
        periodMonth: 5,
        paydayWindowStart: "2026-06-01",
        paydayWindowEnd: "2026-06-28",
        eligibleDays: 31,
        calendarDaysInMonth: 31,
        grossAmount: "204000.00",
      });
    } finally {
      await app.close();
    }
  });

  it("manages monthly unpaid leave records, deducts payroll and projections, and locks after finalization (AC-06.18..06.23)", async () => {
    const { authentication } = createTestAuthentication();
    const repository = new InMemoryPayrollRepository();
    const payroll = createTestPayroll(repository, () => new Date("2026-04-20T10:00:00.000Z"));
    const employeeId = "11111111-1111-4111-8111-111111111111";

    repository.contexts.push({
      employee: {
        id: employeeId,
        employeeCode: "EMP-010",
        fullName: "Meera Nair",
        country: "United States",
        department: "Engineering",
        jobTitle: "Engineer",
        employmentType: "FULL_TIME",
      },
      employmentPeriod: {
        id: "22222222-2222-4222-8222-222222222222",
        startDate: "2026-01-01",
        endDate: null,
      },
      salaryStructure: {
        id: "33333333-3333-4333-8333-333333333333",
        currencyCode: "USD",
        currencyPrecision: 2,
        components: [
          {
            code: "BASIC",
            name: "Basic Salary",
            category: "EARNING",
            calculationType: "FIXED",
            percentageBasis: null,
            isProratable: true,
            value: "3000.00",
            sortOrder: 0,
          },
          {
            code: "BONUS",
            name: "Retention Bonus",
            category: "EARNING",
            calculationType: "FIXED",
            percentageBasis: null,
            isProratable: false,
            value: "500.00",
            sortOrder: 1,
          },
        ],
      },
    });

    const app = buildApp({ authentication, payroll });
    await app.ready();
    try {
      await request(app.server).get("/unpaid-leave-entries").expect(401);

      await request(app.server)
        .post("/auth/register")
        .send({ email: "hr-leave@example.test", password: "HrPass1!" })
        .expect(201);
      const login = await request(app.server)
        .post("/auth/login")
        .send({ email: "hr-leave@example.test", password: "HrPass1!" })
        .expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      await request(app.server)
        .post(`/employees/${employeeId}/unpaid-leaves`)
        .set("Authorization", authorization)
        .send({ startDate: "2026-04-10", endDate: "2026-04-11", leavePortion: "0.5" })
        .expect(400);

      await request(app.server)
        .post(`/employees/${employeeId}/unpaid-leaves`)
        .set("Authorization", authorization)
        .send({ startDate: "2025-12-31", leavePortion: "1" })
        .expect(400);

      const fullDay = await request(app.server)
        .post(`/employees/${employeeId}/unpaid-leaves`)
        .set("Authorization", authorization)
        .send({ startDate: "2026-04-10", leavePortion: "1", reason: "Personal day" })
        .expect(200);
      expect(fullDay.body.data).toHaveLength(1);
      expect(fullDay.body.data[0]).toMatchObject({
        employeeId,
        leaveDate: "2026-04-10",
        periodYear: 2026,
        periodMonth: 4,
        leavePortion: "1",
        reason: "Personal day",
      });

      await request(app.server)
        .post(`/employees/${employeeId}/unpaid-leaves`)
        .set("Authorization", authorization)
        .send({ startDate: "2026-04-15", leavePortion: "0.5", reason: "Afternoon off" })
        .expect(200);

      const entriesRes = await request(app.server)
        .get("/unpaid-leave-entries?periodYear=2026&periodMonth=4")
        .set("Authorization", authorization)
        .expect(200);
      expect(entriesRes.body.data.total).toBe(2);
      expect(entriesRes.body.data.items.map((item: { leaveDate: string }) => item.leaveDate)).toEqual([
        "2026-04-10",
        "2026-04-15",
      ]);

      const listRes = await request(app.server)
        .get("/unpaid-leaves?periodYear=2026&periodMonth=4")
        .set("Authorization", authorization)
        .expect(200);
      expect(listRes.body.data.total).toBe(1);
      expect(listRes.body.data.items[0].unpaidDays).toBe("1.5");

      await request(app.server)
        .post("/payroll/generate")
        .set("Authorization", authorization)
        .send({ periodYear: 2026, periodMonth: 4, paydayDay: 5 })
        .expect(202);
      const genList = await request(app.server)
        .get("/payroll?periodYear=2026&periodMonth=4")
        .set("Authorization", authorization)
        .expect(200);
      expect(genList.body.data.items[0]).toMatchObject({
        eligibleDays: 30,
        unpaidLeaveDays: "1.5",
        paidDays: "28.5",
        grossAmount: "3350.00",
      });

      const recordId = genList.body.data.items[0].id as string;

      await request(app.server)
        .post(`/employees/${employeeId}/unpaid-leaves`)
        .set("Authorization", authorization)
        .send({ startDate: "2026-04-20", endDate: "2026-04-21" })
        .expect(200);

      const updatedDraft = await request(app.server)
        .get(`/payroll/${recordId}`)
        .set("Authorization", authorization)
        .expect(200);
      expect(updatedDraft.body.data).toMatchObject({
        unpaidLeaveDays: "3.5",
        paidDays: "26.5",
        grossAmount: "3150.00",
      });

      await request(app.server)
        .delete(`/employees/${employeeId}/unpaid-leave-entries/2026-04-15`)
        .set("Authorization", authorization)
        .expect(200);

      const afterDeleteDraft = await request(app.server)
        .get(`/payroll/${recordId}`)
        .set("Authorization", authorization)
        .expect(200);
      expect(afterDeleteDraft.body.data).toMatchObject({
        unpaidLeaveDays: "3",
        paidDays: "27",
        grossAmount: "3200.00",
      });

      await request(app.server)
        .post(`/payroll/${recordId}/finalize`)
        .set("Authorization", authorization)
        .expect(200);

      const blocked = await request(app.server)
        .post(`/employees/${employeeId}/unpaid-leaves`)
        .set("Authorization", authorization)
        .send({ startDate: "2026-04-25", leavePortion: "1" })
        .expect(409);
      expect(blocked.body.error.code).toBe("PAYROLL_ALREADY_FINALIZED");
    } finally {
      await app.close();
    }
  });
});
