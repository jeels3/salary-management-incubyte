import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { createTestAuthentication } from "../support/authentication.js";
import { createTestSalaryComponentService } from "../support/salary-components.js";

describe("Salary component management API", () => {
  it("protects /currencies and /salary-components and lists empty components when authenticated (BR-64, FR-02)", async () => {
    const { authentication } = createTestAuthentication();
    const { service: salaryComponents } = createTestSalaryComponentService();
    const app = buildApp({ authentication, salaryComponents });
    await app.ready();
    try {
      await request(app.server).get("/currencies").expect(401);
      await request(app.server).get("/salary-components").expect(401);

      await request(app.server)
        .post("/auth/register")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(201);
      const login = await request(app.server)
        .post("/auth/login")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      const currencies = await request(app.server)
        .get("/currencies")
        .set("Authorization", authorization);
      expect(currencies.status).toBe(200);
      expect(currencies.body.data.map((c: { code: string }) => c.code)).toContain("USD");

      const components = await request(app.server)
        .get("/salary-components")
        .set("Authorization", authorization);
      expect(components.status).toBe(200);
      expect(components.body).toStrictEqual({ data: [] });
    } finally {
      await app.close();
    }
  });

  it("creates salary components via POST /salary-components and rejects invalid rules and duplicates (AC-02.1..AC-02.8)", async () => {
    const { authentication } = createTestAuthentication();
    const { service: salaryComponents } = createTestSalaryComponentService();
    const app = buildApp({ authentication, salaryComponents });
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
        .post("/salary-components")
        .set("Authorization", authorization)
        .send({
          code: "basic",
          name: "Basic Salary",
          category: "EARNING",
          calculationType: "FIXED",
          defaultValue: "3000",
          defaultCurrencyCode: "USD",
          isProratable: true,
        })
        .expect(201);
      expect(created.body.data).toMatchObject({
        code: "BASIC",
        category: "EARNING",
        calculationType: "FIXED",
        percentageBasis: null,
        defaultCurrencyCode: "USD",
        isActive: true,
      });

      await request(app.server)
        .post("/salary-components")
        .set("Authorization", authorization)
        .send({
          code: "BASIC",
          name: "Duplicate Basic",
          category: "EARNING",
          calculationType: "FIXED",
          defaultValue: "3000",
          defaultCurrencyCode: "USD",
        })
        .expect(409);

      await request(app.server)
        .post("/salary-components")
        .set("Authorization", authorization)
        .send({
          code: "BAD_EARN",
          name: "Bad Earning",
          category: "EARNING",
          calculationType: "PERCENTAGE",
          percentageBasis: "GROSS",
          defaultValue: "10",
        })
        .expect(400);

      const highEmployer = await request(app.server)
        .post("/salary-components")
        .set("Authorization", authorization)
        .send({
          code: "MATCH_150",
          name: "Employer Match",
          category: "EMPLOYER_CONTRIBUTION",
          calculationType: "PERCENTAGE",
          percentageBasis: "BASIC",
          defaultValue: "150",
        })
        .expect(201);
      expect(highEmployer.body.data.defaultValue).toBe("150");
    } finally {
      await app.close();
    }
  });

  it("reads, filters, and updates salary components via HTTP endpoints (FR-02)", async () => {
    const { authentication } = createTestAuthentication();
    const { service: salaryComponents } = createTestSalaryComponentService();
    const app = buildApp({ authentication, salaryComponents });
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

      const transport = await request(app.server)
        .post("/salary-components")
        .set("Authorization", authorization)
        .send({
          code: "TRANSPORT",
          name: "Transport Allowance",
          category: "EARNING",
          calculationType: "FIXED",
          defaultValue: "200",
          defaultCurrencyCode: "USD",
          isProratable: false,
        })
        .expect(201);
      const componentId: string = transport.body.data.id;

      await request(app.server)
        .post("/salary-components")
        .set("Authorization", authorization)
        .send({
          code: "PF",
          name: "Provident Fund",
          category: "DEDUCTION",
          calculationType: "PERCENTAGE",
          percentageBasis: "BASIC",
          defaultValue: "12",
        })
        .expect(201);

      const fetched = await request(app.server)
        .get(`/salary-components/${componentId}`)
        .set("Authorization", authorization)
        .expect(200);
      expect(fetched.body.data.code).toBe("TRANSPORT");

      const updated = await request(app.server)
        .patch(`/salary-components/${componentId}`)
        .set("Authorization", authorization)
        .send({ defaultValue: "250", isActive: false })
        .expect(200);
      expect(updated.body.data.defaultValue).toBe("250");
      expect(updated.body.data.isActive).toBe(false);

      const activeFiltered = await request(app.server)
        .get("/salary-components?isActive=true&category=DEDUCTION")
        .set("Authorization", authorization)
        .expect(200);
      expect(activeFiltered.body.data.map((c: { code: string }) => c.code)).toStrictEqual(["PF"]);

      await request(app.server)
        .get("/salary-components/not-a-uuid")
        .set("Authorization", authorization)
        .expect(400);

      await request(app.server)
        .get("/salary-components/00000000-0000-4000-8000-999999999999")
        .set("Authorization", authorization)
        .expect(404);
    } finally {
      await app.close();
    }
  });
});
