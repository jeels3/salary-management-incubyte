import request from "supertest";
import { describe, expect, it } from "vitest";
import { AnalyticsService } from "../../src/analytics/application/analytics.service.js";
import { buildApp } from "../../src/app.js";
import { createTestAuthentication } from "../support/authentication.js";
import { InMemoryAnalyticsRepository } from "../support/analytics.js";

describe("Salary analytics API (FR-08, AC-08.1..08.9)", () => {
  it("protects /analytics/salary, defaults to gross, honors net/ctc, filters, and handles empty results", async () => {
    const { authentication } = createTestAuthentication();
    const repository = new InMemoryAnalyticsRepository();
    repository.rows.push(
      {
        employeeId: "e1",
        employeeStatus: "ACTIVE",
        periodYear: 2026,
        periodMonth: 1,
        countrySnapshot: "India",
        departmentSnapshot: "Engineering",
        employmentTypeSnapshot: "FULL_TIME",
        currencyCode: "INR",
        grossAmount: "85000.00",
        deductionsAmount: "8500.00",
        netAmount: "76500.00",
        employerContributionsAmount: "4250.00",
        ctcAmount: "89250.00",
        grossUsd: "1000.00",
        deductionsUsd: "100.00",
        netUsd: "900.00",
        employerContributionsUsd: "50.00",
        ctcUsd: "1050.00",
        components: [
          {
            componentCode: "BASIC",
            componentName: "Basic Salary",
            category: "EARNING",
            calculatedAmountUsd: "1000.00",
          },
        ],
      },
      {
        employeeId: "e2",
        employeeStatus: "ACTIVE",
        periodYear: 2026,
        periodMonth: 1,
        countrySnapshot: "United States",
        departmentSnapshot: "Finance",
        employmentTypeSnapshot: "FULL_TIME",
        currencyCode: "USD",
        grossAmount: "3000.00",
        deductionsAmount: "300.00",
        netAmount: "2700.00",
        employerContributionsAmount: "300.00",
        ctcAmount: "3300.00",
        grossUsd: "3000.00",
        deductionsUsd: "300.00",
        netUsd: "2700.00",
        employerContributionsUsd: "300.00",
        ctcUsd: "3300.00",
        components: [
          {
            componentCode: "BASIC",
            componentName: "Basic Salary",
            category: "EARNING",
            calculatedAmountUsd: "3000.00",
          },
        ],
      },
    );

    const analytics = new AnalyticsService(repository);
    const app = buildApp({ authentication, analytics });
    await app.ready();
    try {
      await request(app.server).get("/analytics/salary").expect(401);

      await request(app.server)
        .post("/auth/register")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(201);
      const login = await request(app.server)
        .post("/auth/login")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      const defaultReport = await request(app.server)
        .get("/analytics/salary")
        .set("Authorization", authorization)
        .expect(200);
      expect(defaultReport.body.data.metric).toBe("gross");
      expect(defaultReport.body.data.totals.selectedMetricUsd).toBe("4000.00");
      expect(defaultReport.body.data.averageUsd).toBe("2000.00");
      expect(defaultReport.body.data.medianUsd).toBe("2000.00");
      expect(defaultReport.body.data.byComponent[0].totalUsd).toBe("4000.00");

      const ctcIndia = await request(app.server)
        .get("/analytics/salary?metric=ctc&country=India")
        .set("Authorization", authorization)
        .expect(200);
      expect(ctcIndia.body.data.metric).toBe("ctc");
      expect(ctcIndia.body.data.headcount).toBe(1);
      expect(ctcIndia.body.data.totals.selectedMetricUsd).toBe("1050.00");

      const empty = await request(app.server)
        .get("/analytics/salary?country=Nowhere")
        .set("Authorization", authorization)
        .expect(200);
      expect(empty.body.data.headcount).toBe(0);
      expect(empty.body.data.totals.grossUsd).toBe("0.00");
      expect(empty.body.data.averageUsd).toBeNull();
      expect(empty.body.data.medianUsd).toBeNull();
      expect(empty.body.data.minUsd).toBeNull();
      expect(empty.body.data.maxUsd).toBeNull();
    } finally {
      await app.close();
    }
  });
});
