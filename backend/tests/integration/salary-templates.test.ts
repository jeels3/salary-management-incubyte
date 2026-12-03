import { randomUUID } from "node:crypto";
import request from "supertest";
import { expect, it } from "vitest";
import { seedCurrencies } from "../../prisma/seed.js";
import { buildApp } from "../../src/app.js";
import { createAuthenticationServices } from "../../src/auth/authentication.js";
import { createDatabase } from "../../src/db.js";
import type { Prisma } from "../../src/generated/prisma/client.js";
import { createSalaryTemplateService } from "../../src/salary-templates/salary-templates.js";

it("persists salary templates, previews via FR-05, enforces CI name uniqueness, and leaves assignment snapshots intact (FR-03, FR-05, AC-03.7, PD-06)", async () => {
  await withDatabaseTransaction(async (transaction) => {
    await seedCurrencies(transaction);
    const authentication = createAuthenticationServices(transaction);
    const salaryTemplates = createSalaryTemplateService(transaction);
    const app = buildApp({ authentication, salaryTemplates });
    await app.ready();
    try {
      await request(app.server).get("/salary-templates").expect(401);

      const hrCredentials = { email: `hr-${randomUUID()}@example.test`, password: "HrPass1!" };
      await request(app.server).post("/auth/register").send(hrCredentials).expect(201);
      const login = await request(app.server).post("/auth/login").send(hrCredentials).expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      const existingBasic = await transaction.salaryComponent.findFirst({
        where: { code: { equals: "BASIC", mode: "insensitive" } },
      });
      const basic =
        existingBasic ??
        (await transaction.salaryComponent.create({
          data: {
            code: "BASIC",
            name: "Basic Salary",
            category: "EARNING",
            calculationType: "FIXED",
            defaultValue: "3000",
            defaultCurrencyCode: "USD",
            isProratable: true,
            isActive: true,
          },
        }));

      const suffix = randomUUID().slice(0, 6).toUpperCase();
      const hra = await transaction.salaryComponent.create({
        data: {
          code: `HRA_${suffix}`,
          name: "Housing Allowance",
          category: "EARNING",
          calculationType: "PERCENTAGE",
          percentageBasis: "BASIC",
          defaultValue: "20",
          isProratable: true,
          isActive: true,
        },
      });
      const pf = await transaction.salaryComponent.create({
        data: {
          code: `PF_${suffix}`,
          name: "Provident Fund",
          category: "DEDUCTION",
          calculationType: "PERCENTAGE",
          percentageBasis: "GROSS",
          defaultValue: "10",
          isProratable: false,
          isActive: true,
        },
      });

      const templateName = `India Tech ${suffix}`;
      const created = await request(app.server)
        .post("/salary-templates")
        .set("Authorization", authorization)
        .send({
          name: templateName,
          description: "Standard engineering template",
          currencyCode: "INR",
          components: [
            { componentId: basic.id, value: "40000", sortOrder: 1 },
            { componentId: hra.id, value: "20", sortOrder: 2 },
            { componentId: pf.id, value: "10", sortOrder: 3 },
          ],
        })
        .expect(201);
      const templateId: string = created.body.data.id;

      await request(app.server)
        .post("/salary-templates")
        .set("Authorization", authorization)
        .send({
          name: templateName.toLowerCase(),
          currencyCode: "INR",
          components: [{ componentId: basic.id, value: "40000" }],
        })
        .expect(409);

      const preview = await request(app.server)
        .post("/salary-templates/preview")
        .set("Authorization", authorization)
        .send({
          currencyCode: "INR",
          components: [
            { componentId: basic.id, value: "40000" },
            { componentId: hra.id, value: "20" },
            { componentId: pf.id, value: "10" },
          ],
        })
        .expect(200);
      expect(preview.body.data.totals).toStrictEqual({
        gross: "48000.00",
        deductions: "4800.00",
        net: "43200.00",
        employerContributions: "0.00",
        ctc: "48000.00",
      });

      const employee = await transaction.employee.create({
        data: {
          employeeCode: `EMP-ST-${suffix}`,
          email: `st-${suffix.toLowerCase()}@acme.test`,
          fullName: "Template Snapshot Employee",
          country: "India",
          department: "Engineering",
          jobTitle: "Engineer",
          employmentType: "FULL_TIME",
          employmentPeriods: {
            create: { startDate: new Date("2026-01-01T00:00:00.000Z") },
          },
        },
        include: { employmentPeriods: true },
      });

      const structure = await transaction.salaryStructure.create({
        data: {
          employeeId: employee.id,
          employmentPeriodId: employee.employmentPeriods[0].id,
          sourceTemplateId: templateId,
          currencyCode: "INR",
          effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
          components: {
            create: [
              {
                componentId: basic.id,
                componentCode: "BASIC",
                componentName: "Basic Salary",
                category: "EARNING",
                calculationType: "FIXED",
                isProratable: true,
                value: "40000",
                sortOrder: 1,
              },
              {
                componentId: hra.id,
                componentCode: hra.code,
                componentName: hra.name,
                category: "EARNING",
                calculationType: "PERCENTAGE",
                percentageBasis: "BASIC",
                isProratable: true,
                value: "20",
                sortOrder: 2,
              },
            ],
          },
        },
        include: { components: true },
      });

      const updated = await request(app.server)
        .patch(`/salary-templates/${templateId}`)
        .set("Authorization", authorization)
        .send({
          components: [
            { componentId: basic.id, value: "55000", sortOrder: 1 },
            { componentId: hra.id, value: "30", sortOrder: 2 },
          ],
        })
        .expect(200);
      expect(updated.body.data.components).toHaveLength(2);
      expect(updated.body.data.components[1].value).toBe("30");

      const persistedSnapshots = await transaction.salaryStructureComponent.findMany({
        where: { salaryStructureId: structure.id },
        orderBy: { sortOrder: "asc" },
      });
      expect(persistedSnapshots[0].value.toString()).toBe("40000");
      expect(persistedSnapshots[1].value.toString()).toBe("20");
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
  const rollback = new Error("Rollback synthetic salary template fixtures");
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
