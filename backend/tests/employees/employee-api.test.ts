import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { createTestAuthentication } from "../support/authentication.js";
import { createTestEmployeeService } from "../support/employees.js";

describe("Employee management API", () => {
  it("denies unauthenticated access to /employees and returns an empty directory when authenticated (AC-09.3, BR-64)", async () => {
    const { authentication } = createTestAuthentication();
    const { service: employees } = createTestEmployeeService();
    const app = buildApp({ authentication, employees });
    await app.ready();
    try {
      const unauthenticated = await request(app.server).get("/employees");
      expect(unauthenticated.status).toBe(401);
      expect(unauthenticated.body).toStrictEqual({
        error: { code: "INVALID_SESSION", message: "A valid session is required" },
      });

      await request(app.server)
        .post("/auth/register")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(201);
      const login = await request(app.server)
        .post("/auth/login")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      const listResponse = await request(app.server)
        .get("/employees")
        .set("Authorization", authorization);
      expect(listResponse.status).toBe(200);
      expect(listResponse.body).toStrictEqual({
        data: {
          items: [],
          pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
        },
      });
    } finally {
      await app.close();
    }
  });

  it("creates an employee via POST /employees and rejects duplicates and validation errors (AC-01.1..AC-01.4)", async () => {
    const { authentication } = createTestAuthentication();
    const { service: employees } = createTestEmployeeService();
    const app = buildApp({ authentication, employees });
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

      const payload = {
        employeeCode: "emp-100",
        email: "Jane.Doe@Acme.Test",
        fullName: "Jane Doe",
        country: "USA",
        department: "Engineering",
        jobTitle: "Staff Engineer",
        employmentType: "FULL_TIME",
        joiningDate: "2026-04-16",
      };

      const created = await request(app.server)
        .post("/employees")
        .set("Authorization", authorization)
        .send(payload);
      expect(created.status).toBe(201);
      expect(created.body.data).toMatchObject({
        employeeCode: "EMP-100",
        email: "jane.doe@acme.test",
        status: "ACTIVE",
        joiningDate: "2026-04-16",
        lastWorkingDate: null,
      });

      const duplicateCode = await request(app.server)
        .post("/employees")
        .set("Authorization", authorization)
        .send({ ...payload, email: "other@acme.test" });
      expect(duplicateCode.status).toBe(409);
      expect(duplicateCode.body.error.code).toBe("EMPLOYEE_CODE_ALREADY_EXISTS");

      const duplicateEmail = await request(app.server)
        .post("/employees")
        .set("Authorization", authorization)
        .send({ ...payload, employeeCode: "EMP-101" });
      expect(duplicateEmail.status).toBe(409);
      expect(duplicateEmail.body.error.code).toBe("EMPLOYEE_EMAIL_ALREADY_EXISTS");

      const invalid = await request(app.server)
        .post("/employees")
        .set("Authorization", authorization)
        .send({ ...payload, employeeCode: "" });
      expect(invalid.status).toBe(400);
    } finally {
      await app.close();
    }
  });

  it("reads and updates an employee via GET /employees/:id and PATCH /employees/:id (FR-01)", async () => {
    const { authentication } = createTestAuthentication();
    const { service: employees } = createTestEmployeeService();
    const app = buildApp({ authentication, employees });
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
        .post("/employees")
        .set("Authorization", authorization)
        .send({
          employeeCode: "EMP-200",
          email: "maya@acme.test",
          fullName: "Maya Patel",
          country: "India",
          department: "Engineering",
          jobTitle: "Developer",
          employmentType: "FULL_TIME",
          joiningDate: "2026-01-15",
        })
        .expect(201);
      const employeeId = created.body.data.id;

      const fetched = await request(app.server)
        .get(`/employees/${employeeId}`)
        .set("Authorization", authorization)
        .expect(200);
      expect(fetched.body.data.id).toBe(employeeId);

      const updated = await request(app.server)
        .patch(`/employees/${employeeId}`)
        .set("Authorization", authorization)
        .send({ department: "Architecture", jobTitle: "Principal Engineer" })
        .expect(200);
      expect(updated.body.data.department).toBe("Architecture");
      expect(updated.body.data.jobTitle).toBe("Principal Engineer");

      await request(app.server)
        .get("/employees/not-a-uuid")
        .set("Authorization", authorization)
        .expect(400);

      await request(app.server)
        .get("/employees/00000000-0000-4000-8000-999999999999")
        .set("Authorization", authorization)
        .expect(404);
    } finally {
      await app.close();
    }
  });

  it("searches by name or code, filters, sorts, and paginates employees (FR-01, AC-01.6)", async () => {
    const { authentication } = createTestAuthentication();
    const { service: employees } = createTestEmployeeService();
    const app = buildApp({ authentication, employees });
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

      const seed = [
        { employeeCode: "EMP-003", email: "zara@acme.test", fullName: "Zara Khan", country: "India", department: "Engineering", jobTitle: "Engineer", employmentType: "FULL_TIME", joiningDate: "2026-01-01" },
        { employeeCode: "EMP-001", email: "aman@acme.test", fullName: "Aman Verma", country: "India", department: "Engineering", jobTitle: "Staff Engineer", employmentType: "FULL_TIME", joiningDate: "2026-01-02" },
        { employeeCode: "EMP-002", email: "liam@acme.test", fullName: "Liam Brooks", country: "USA", department: "Finance", jobTitle: "Analyst", employmentType: "PART_TIME", joiningDate: "2026-01-03" },
        { employeeCode: "EMP-004", email: "meera@acme.test", fullName: "Meera Nair", country: "India", department: "Engineering", jobTitle: "QA", employmentType: "CONTRACT", joiningDate: "2026-01-04" },
      ];
      for (const item of seed) {
        await request(app.server).post("/employees").set("Authorization", authorization).send(item).expect(201);
      }

      const sortedPage1 = await request(app.server)
        .get("/employees?country=India&department=Engineering&employmentType=FULL_TIME&sortBy=fullName&sortOrder=asc&page=1&pageSize=1")
        .set("Authorization", authorization)
        .expect(200);
      expect(sortedPage1.body.data.items.map((e: { fullName: string }) => e.fullName)).toStrictEqual(["Aman Verma"]);
      expect(sortedPage1.body.data.pagination).toStrictEqual({
        page: 1,
        pageSize: 1,
        total: 2,
        totalPages: 2,
      });

      const byCode = await request(app.server)
        .get("/employees?search=002")
        .set("Authorization", authorization)
        .expect(200);
      expect(byCode.body.data.items.map((e: { employeeCode: string }) => e.employeeCode)).toStrictEqual(["EMP-002"]);

      const byName = await request(app.server)
        .get("/employees?search=khan")
        .set("Authorization", authorization)
        .expect(200);
      expect(byName.body.data.items.map((e: { fullName: string }) => e.fullName)).toStrictEqual(["Zara Khan"]);
    } finally {
      await app.close();
    }
  });

  it("deactivates and reactivates an employee via HTTP endpoints (AC-01.5, AC-01.7, AC-01.8)", async () => {
    const { authentication } = createTestAuthentication();
    const { service: employees } = createTestEmployeeService();
    const app = buildApp({ authentication, employees });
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
        .post("/employees")
        .set("Authorization", authorization)
        .send({
          employeeCode: "EMP-300",
          email: "omar@acme.test",
          fullName: "Omar Ali",
          country: "UAE",
          department: "Sales",
          jobTitle: "Account Executive",
          employmentType: "FULL_TIME",
          joiningDate: "2026-02-01",
        })
        .expect(201);
      const employeeId = created.body.data.id;

      await request(app.server)
        .post(`/employees/${employeeId}/deactivate`)
        .set("Authorization", authorization)
        .send({ lastWorkingDate: "2026-01-31" })
        .expect(400);

      const deactivated = await request(app.server)
        .post(`/employees/${employeeId}/deactivate`)
        .set("Authorization", authorization)
        .send({ lastWorkingDate: "2026-04-15" })
        .expect(200);
      expect(deactivated.body.data.status).toBe("INACTIVE");
      expect(deactivated.body.data.lastWorkingDate).toBe("2026-04-15");

      const reactivated = await request(app.server)
        .post(`/employees/${employeeId}/reactivate`)
        .set("Authorization", authorization)
        .send({ joiningDate: "2026-05-01" })
        .expect(200);
      expect(reactivated.body.data.status).toBe("ACTIVE");
      expect(reactivated.body.data.joiningDate).toBe("2026-05-01");
      expect(reactivated.body.data.employmentPeriods).toHaveLength(2);
    } finally {
      await app.close();
    }
  });
});
