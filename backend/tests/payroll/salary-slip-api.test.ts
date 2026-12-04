import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { PayrollService } from "../../src/payroll/application/payroll.service.js";
import { PdfkitSalarySlipRenderer } from "../../src/payroll/infrastructure/pdfkit-salary-slip-renderer.js";
import { createTestAuthentication } from "../support/authentication.js";
import {
  InMemoryPayrollQueue,
  InMemoryPayrollRepository,
  InMemoryPayrollRunRepository,
} from "../support/payroll.js";

describe("Salary slip API (FR-06, BR-53, BR-64)", () => {
  it("protects salary slip endpoints, rejects unpaid or draft months, and serves finalized JSON and PDF slips", async () => {
    const { authentication } = createTestAuthentication();
    const repository = new InMemoryPayrollRepository();
    const runRepository = new InMemoryPayrollRunRepository();
    const queue = new InMemoryPayrollQueue(true);
    const payroll = new PayrollService(
      repository,
      () => new Date("2026-05-06T09:30:00.000Z"),
      new PdfkitSalarySlipRenderer(),
      runRepository,
      queue,
    );
    queue.bindService(payroll);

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
        startDate: "2026-04-01",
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
            value: "100000.00",
            sortOrder: 0,
          },
          {
            code: "PF_EMP",
            name: "Provident Fund",
            category: "DEDUCTION",
            calculationType: "PERCENTAGE",
            percentageBasis: "BASIC",
            isProratable: true,
            value: "12",
            sortOrder: 1,
          },
        ],
      },
    });
    repository.rates.set("INR", [
      { id: "44444444-4444-4444-8444-444444444444", effectiveDate: "2026-04-30", ratePerUsd: "85" },
    ]);

    const app = buildApp({ authentication, payroll });
    await app.ready();

    try {
      await request(app.server).get(`/employees/${employeeId}/salary-slips/2026/4`).expect(401);
      await request(app.server).get(`/employees/${employeeId}/salary-slips/2026/4/pdf`).expect(401);
      await request(app.server).get(`/payroll/55555555-5555-4555-8555-555555555555/salary-slip`).expect(401);
      await request(app.server).get(`/payroll/55555555-5555-4555-8555-555555555555/salary-slip.pdf`).expect(401);

      await request(app.server)
        .post("/auth/register")
        .send({ email: "hr-slip@example.test", password: "HrPass1!" })
        .expect(201);
      const login = await request(app.server)
        .post("/auth/login")
        .send({ email: "hr-slip@example.test", password: "HrPass1!" })
        .expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      await request(app.server)
        .get(`/employees/${employeeId}/salary-slips/2026/13`)
        .set("Authorization", authorization)
        .expect(400);

      const unknownEmployee = await request(app.server)
        .get("/employees/99999999-9999-4999-8999-999999999999/salary-slips/2026/4")
        .set("Authorization", authorization)
        .expect(404);
      expect(unknownEmployee.body.error.code).toBe("EMPLOYEE_NOT_FOUND");

      const unpaidMonth = await request(app.server)
        .get(`/employees/${employeeId}/salary-slips/2026/4`)
        .set("Authorization", authorization)
        .expect(404);
      expect(unpaidMonth.body.error.code).toBe("SALARY_SLIP_NOT_FOUND");

      await request(app.server)
        .post("/payroll/generate")
        .set("Authorization", authorization)
        .send({ periodYear: 2026, periodMonth: 4, paydayDay: 5 })
        .expect(202);
      const listRes = await request(app.server)
        .get("/payroll?periodYear=2026&periodMonth=4")
        .set("Authorization", authorization)
        .expect(200);
      const recordId = listRes.body.data.items[0].id as string;

      const draftSlipRes = await request(app.server)
        .get(`/employees/${employeeId}/salary-slips/2026/4`)
        .set("Authorization", authorization)
        .expect(409);
      expect(draftSlipRes.body.error.code).toBe("PAYROLL_NOT_FINALIZED");

      await request(app.server)
        .get(`/payroll/${recordId}/salary-slip.pdf`)
        .set("Authorization", authorization)
        .expect(409);

      await request(app.server)
        .post(`/payroll/${recordId}/finalize`)
        .set("Authorization", authorization)
        .expect(200);

      const slipRes = await request(app.server)
        .get(`/employees/${employeeId}/salary-slips/2026/4`)
        .set("Authorization", authorization)
        .expect(200);
      expect(slipRes.body.data.payrollRecordId).toBe(recordId);
      expect(slipRes.body.data.employee.employeeCode).toBe("EMP-001");
      expect(slipRes.body.data.totals.netAmount).toBe("88000.00");

      const slipByIdRes = await request(app.server)
        .get(`/payroll/${recordId}/salary-slip`)
        .set("Authorization", authorization)
        .expect(200);
      expect(slipByIdRes.body.data).toEqual(slipRes.body.data);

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
      expect(pdfRes.headers["content-disposition"]).toBe('attachment; filename="salary-slip-EMP-001-2026-04.pdf"');
      expect(pdfRes.headers["cache-control"]).toBe("no-store");
      expect(Buffer.isBuffer(pdfRes.body)).toBe(true);
      expect((pdfRes.body as Buffer).subarray(0, 5).toString("ascii")).toBe("%PDF-");

      const pdfByIdRes = await request(app.server)
        .get(`/payroll/${recordId}/salary-slip.pdf`)
        .set("Authorization", authorization)
        .buffer(true)
        .parse((res, callback) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk: Buffer) => chunks.push(chunk));
          res.on("end", () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect((pdfByIdRes.body as Buffer).subarray(0, 5).toString("ascii")).toBe("%PDF-");
    } finally {
      await app.close();
    }
  });
});
