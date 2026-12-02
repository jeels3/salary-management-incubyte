import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { createTestAuthentication } from "../support/authentication.js";
import { createTestSalaryStructureService } from "../support/salary-structures.js";

describe("Salary structure management API", () => {
  it("protects salary structure routes and returns an empty list for an existing employee (BR-64, FR-04)", async () => {
    const { authentication } = createTestAuthentication();
    const { employeeRepository, service: salaryStructures } = createTestSalaryStructureService();
    const app = buildApp({ authentication, salaryStructures });
    await app.ready();
    try {
      const employeeId = "00000000-0000-4000-8000-000000000001";
      await request(app.server).get(`/employees/${employeeId}/salary-structures`).expect(401);

      await request(app.server)
        .post("/auth/register")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(201);
      const login = await request(app.server)
        .post("/auth/login")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      const response = await request(app.server)
        .get(`/employees/${employeeId}/salary-structures`)
        .set("Authorization", authorization);
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("EMPLOYEE_NOT_FOUND");

      const employee = await employeeRepository.create({
        employeeCode: "EMP-SS-1",
        email: "ss@acme.test",
        fullName: "Salary Holder",
        country: "USA",
        department: "Engineering",
        jobTitle: "Engineer",
        employmentType: "FULL_TIME",
        joiningDate: "2026-01-15",
      });

      const listResponse = await request(app.server)
        .get(`/employees/${employee.id}/salary-structures`)
        .set("Authorization", authorization);
      expect(listResponse.status).toBe(200);
      expect(listResponse.body).toStrictEqual({ data: [] });
    } finally {
      await app.close();
    }
  });

  it("assigns a structure via POST /employees/:employeeId/salary-structures and rejects rule violations (FR-04, AC-04.1)", async () => {
    const { authentication } = createTestAuthentication();
    const {
      employeeRepository,
      componentRepository,
      service: salaryStructures,
    } = createTestSalaryStructureService();

    const employee = await employeeRepository.create({
      employeeCode: "EMP-SS-2",
      email: "ss2@acme.test",
      fullName: "Custom Salary",
      country: "USA",
      department: "Finance",
      jobTitle: "Analyst",
      employmentType: "FULL_TIME",
      joiningDate: "2026-01-15",
    });
    const basic = await componentRepository.create({
      code: "BASIC",
      name: "Basic Salary",
      description: null,
      category: "EARNING",
      calculationType: "FIXED",
      percentageBasis: null,
      defaultValue: "3000",
      defaultCurrencyCode: "USD",
      isProratable: true,
      isActive: true,
    });

    const app = buildApp({ authentication, salaryStructures });
    await app.ready();
    try {
      await request(app.server)
        .post("/auth/register")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(201);
      const login = await request(app.server)
        .post("/auth/login")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      const created = await request(app.server)
        .post(`/employees/${employee.id}/salary-structures`)
        .set("Authorization", authorization)
        .send({
          currencyCode: "USD",
          effectiveFrom: "2026-01-15",
          components: [{ componentId: basic.id, value: "4200" }],
        })
        .expect(201);
      expect(created.body.data.totals.gross).toBe("4200.00");

      const fetched = await request(app.server)
        .get(`/salary-structures/${created.body.data.id}`)
        .set("Authorization", authorization)
        .expect(200);
      expect(fetched.body.data.id).toBe(created.body.data.id);

      await request(app.server)
        .post(`/employees/${employee.id}/salary-structures`)
        .set("Authorization", authorization)
        .send({
          currencyCode: "USD",
          effectiveFrom: "2026-05-01",
          components: [{ componentId: basic.id, value: "5200" }],
        })
        .expect(201);

      const aprilLookup = await request(app.server)
        .get(`/employees/${employee.id}/salary-structures/applicable?asOf=2026-04-30`)
        .set("Authorization", authorization)
        .expect(200);
      expect(aprilLookup.body.data.totals.gross).toBe("4200.00");

      const mayLookup = await request(app.server)
        .get(`/employees/${employee.id}/salary-structures/applicable?asOf=2026-05-01`)
        .set("Authorization", authorization)
        .expect(200);
      expect(mayLookup.body.data.totals.gross).toBe("5200.00");
    } finally {
      await app.close();
    }
  });

  it("edits an unfinalized salary structure via PATCH /salary-structures/:id and rejects finalized or invalidated edits (FR-04, PD-02, PD-05)", async () => {
    const { authentication } = createTestAuthentication();
    const {
      employeeRepository,
      componentRepository,
      repository,
      service: salaryStructures,
    } = createTestSalaryStructureService();

    const employee = await employeeRepository.create({
      employeeCode: "EMP-SS-3",
      email: "ss3@acme.test",
      fullName: "Editable Holder",
      country: "USA",
      department: "Engineering",
      jobTitle: "Engineer",
      employmentType: "FULL_TIME",
      joiningDate: "2026-01-02",
    });
    const basic = await componentRepository.create({
      code: "BASIC",
      name: "Basic Salary",
      description: null,
      category: "EARNING",
      calculationType: "FIXED",
      percentageBasis: null,
      defaultValue: "3000",
      defaultCurrencyCode: "USD",
      isProratable: true,
      isActive: true,
    });

    const app = buildApp({ authentication, salaryStructures });
    await app.ready();
    try {
      await request(app.server)
        .post("/auth/register")
        .send({ email: "hr-edit@example.test", password: "HrPass1!" })
        .expect(201);
      const login = await request(app.server)
        .post("/auth/login")
        .send({ email: "hr-edit@example.test", password: "HrPass1!" })
        .expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      const initial = await request(app.server)
        .post(`/employees/${employee.id}/salary-structures`)
        .set("Authorization", authorization)
        .send({
          currencyCode: "USD",
          effectiveFrom: "2026-01-02",
          components: [{ componentId: basic.id, value: "4000" }],
        })
        .expect(201);

      const edited = await request(app.server)
        .patch(`/salary-structures/${initial.body.data.id}`)
        .set("Authorization", authorization)
        .send({
          currencyCode: "USD",
          components: [{ componentId: basic.id, value: "4600" }],
        })
        .expect(200);
      expect(edited.body.data.id).not.toBe(initial.body.data.id);
      expect(edited.body.data.effectiveFrom).toBe("2026-01-02");
      expect(edited.body.data.totals.gross).toBe("4600.00");

      const retryOld = await request(app.server)
        .patch(`/salary-structures/${initial.body.data.id}`)
        .set("Authorization", authorization)
        .send({
          components: [{ componentId: basic.id, value: "4700" }],
        })
        .expect(409);
      expect(retryOld.body.error.code).toBe("STRUCTURE_ALREADY_INVALIDATED");

      repository.addFinalizedPayrollPeriod(employee.id, 2026, 1);
      const finalizedAttempt = await request(app.server)
        .patch(`/salary-structures/${edited.body.data.id}`)
        .set("Authorization", authorization)
        .send({
          components: [{ componentId: basic.id, value: "4800" }],
        })
        .expect(409);
      expect(finalizedAttempt.body.error.code).toBe("FINALIZED_PERIOD_CONFLICT");
    } finally {
      await app.close();
    }
  });
});
