import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { PayrollService } from "../../src/payroll/application/payroll.service.js";
import { createTestAuthentication } from "../support/authentication.js";
import { InMemoryPayrollRepository } from "../support/payroll.js";

describe("Monthly payroll and proration API (FR-06, AC-06.1..06.17)", () => {
  it("protects /payroll and supports manual draft generation, recalculation, finalization, and immutability", async () => {
    const { authentication } = createTestAuthentication();
    const repository = new InMemoryPayrollRepository();
    const payroll = new PayrollService(repository, () => new Date("2026-05-01T10:00:00.000Z"));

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

      const firstRun = await request(app.server)
        .post("/payroll/generate")
        .set("Authorization", authorization)
        .send({ periodYear: 2026, periodMonth: 4, paydayDay: 5 })
        .expect(200);

      expect(firstRun.body.data.createdCount).toBe(1);
      expect(firstRun.body.data.paydayDate).toBe("2026-05-05");
      expect(firstRun.body.data.records[0].eligibleDays).toBe(15);
      expect(firstRun.body.data.records[0].grossAmount).toBe("85000.00");
      expect(firstRun.body.data.records[0].grossUsd).toBe("1000.00");
      expect(firstRun.body.data.records[0].status).toBe("DRAFT");

      const recordId = firstRun.body.data.records[0].id as string;

      const retryRun = await request(app.server)
        .post("/payroll/generate")
        .set("Authorization", authorization)
        .send({ periodYear: 2026, periodMonth: 4, paydayDay: 5 })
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

      const retryAfterFinalize = await request(app.server)
        .post("/payroll/generate")
        .set("Authorization", authorization)
        .send({ periodYear: 2026, periodMonth: 4, paydayDay: 5 })
        .expect(200);
      expect(retryAfterFinalize.body.data.skippedCount).toBe(1);
      expect(retryAfterFinalize.body.data.skipped[0].reason).toBe("ALREADY_FINALIZED");
    } finally {
      await app.close();
    }
  });
});
