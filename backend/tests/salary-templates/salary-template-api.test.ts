import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { createTestAuthentication } from "../support/authentication.js";
import { createTestSalaryTemplateService } from "../support/salary-templates.js";

describe("Salary template management API", () => {
  it("protects /salary-templates and returns an empty list when authenticated (BR-64, FR-03)", async () => {
    const { authentication } = createTestAuthentication();
    const { service: salaryTemplates } = createTestSalaryTemplateService();
    const app = buildApp({ authentication, salaryTemplates });
    await app.ready();
    try {
      await request(app.server).get("/salary-templates").expect(401);

      await request(app.server)
        .post("/auth/register")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(201);
      const login = await request(app.server)
        .post("/auth/login")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      const templates = await request(app.server)
        .get("/salary-templates")
        .set("Authorization", authorization);
      expect(templates.status).toBe(200);
      expect(templates.body).toStrictEqual({ data: [] });
    } finally {
      await app.close();
    }
  });

  it("creates templates via POST /salary-templates and rejects invalid rules and duplicates (AC-03.1..03.3)", async () => {
    const { authentication } = createTestAuthentication();
    const { componentRepository, service: salaryTemplates } = createTestSalaryTemplateService();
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
    const hra = await componentRepository.create({
      code: "HRA",
      name: "HRA",
      description: null,
      category: "EARNING",
      calculationType: "PERCENTAGE",
      percentageBasis: "BASIC",
      defaultValue: "20",
      defaultCurrencyCode: null,
      isProratable: true,
      isActive: true,
    });

    const app = buildApp({ authentication, salaryTemplates });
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
        .post("/salary-templates")
        .set("Authorization", authorization)
        .send({
          name: "US Core",
          currencyCode: "USD",
          components: [
            { componentId: basic.id, value: "3500", sortOrder: 1 },
            { componentId: hra.id, value: "25", sortOrder: 2 },
          ],
        })
        .expect(201);
      expect(created.body.data.name).toBe("US Core");
      expect(created.body.data.components).toHaveLength(2);

      await request(app.server)
        .post("/salary-templates")
        .set("Authorization", authorization)
        .send({
          name: "us core",
          currencyCode: "USD",
          components: [{ componentId: basic.id }],
        })
        .expect(409);

      await request(app.server)
        .post("/salary-templates")
        .set("Authorization", authorization)
        .send({
          name: "Missing Basic",
          currencyCode: "USD",
          components: [{ componentId: hra.id }],
        })
        .expect(400);
    } finally {
      await app.close();
    }
  });

  it("retrieves, filters, updates templates and previews salary via HTTP endpoints (FR-03, FR-05)", async () => {
    const { authentication } = createTestAuthentication();
    const { componentRepository, service: salaryTemplates } = createTestSalaryTemplateService();
    const basic = await componentRepository.create({
      code: "BASIC",
      name: "Basic Salary",
      description: null,
      category: "EARNING",
      calculationType: "FIXED",
      percentageBasis: null,
      defaultValue: "4000",
      defaultCurrencyCode: "USD",
      isProratable: true,
      isActive: true,
    });
    const pf = await componentRepository.create({
      code: "PF",
      name: "PF",
      description: null,
      category: "DEDUCTION",
      calculationType: "PERCENTAGE",
      percentageBasis: "BASIC",
      defaultValue: "10",
      defaultCurrencyCode: null,
      isProratable: true,
      isActive: true,
    });

    const app = buildApp({ authentication, salaryTemplates });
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
        .post("/salary-templates")
        .set("Authorization", authorization)
        .send({
          name: "Ops Package",
          currencyCode: "USD",
          components: [
            { componentId: basic.id, value: "4000" },
            { componentId: pf.id, value: "10" },
          ],
        })
        .expect(201);
      const templateId: string = created.body.data.id;

      const fetched = await request(app.server)
        .get(`/salary-templates/${templateId}`)
        .set("Authorization", authorization)
        .expect(200);
      expect(fetched.body.data.name).toBe("Ops Package");

      const updated = await request(app.server)
        .patch(`/salary-templates/${templateId}`)
        .set("Authorization", authorization)
        .send({
          name: "Ops Package V2",
          components: [{ componentId: basic.id, value: "4500" }],
        })
        .expect(200);
      expect(updated.body.data.name).toBe("Ops Package V2");
      expect(updated.body.data.components).toHaveLength(1);

      const preview = await request(app.server)
        .post("/salary-templates/preview")
        .set("Authorization", authorization)
        .send({
          currencyCode: "USD",
          components: [
            { componentId: basic.id, value: "4500" },
            { componentId: pf.id, value: "10" },
          ],
        })
        .expect(200);
      expect(preview.body.data.totals).toStrictEqual({
        gross: "4500.00",
        deductions: "450.00",
        net: "4050.00",
        employerContributions: "0.00",
        ctc: "4500.00",
      });

      await request(app.server)
        .post("/salary-templates/preview")
        .set("Authorization", authorization)
        .send({
          currencyCode: "USD",
          components: [
            { componentId: basic.id, value: "1000" },
            { componentId: pf.id, value: "150" },
          ],
        })
        .expect(400);

      await request(app.server)
        .get("/salary-templates/00000000-0000-4000-8000-999999999999")
        .set("Authorization", authorization)
        .expect(404);
    } finally {
      await app.close();
    }
  });
});
