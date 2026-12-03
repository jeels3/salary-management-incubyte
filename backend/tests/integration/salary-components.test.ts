import { randomUUID } from "node:crypto";
import request from "supertest";
import { expect, it } from "vitest";
import { seedCurrencies } from "../../prisma/seed.js";
import { buildApp } from "../../src/app.js";
import { createAuthenticationServices } from "../../src/auth/authentication.js";
import { createDatabase } from "../../src/db.js";
import type { Prisma } from "../../src/generated/prisma/client.js";
import { createSalaryComponentService } from "../../src/salary-components/salary-components.js";

it("persists salary components with seeded currencies, enforces CI uniqueness, and leaves assignment snapshots intact on master edits (FR-02, BR-33, PD-06)", async () => {
  await withDatabaseTransaction(async (transaction) => {
    await seedCurrencies(transaction);
    const authentication = createAuthenticationServices(transaction);
    const salaryComponents = createSalaryComponentService(transaction);
    const app = buildApp({ authentication, salaryComponents });
    await app.ready();
    try {
      await request(app.server).get("/currencies").expect(401);
      await request(app.server).get("/salary-components").expect(401);

      const hrCredentials = { email: `hr-${randomUUID()}@example.test`, password: "HrPass1!" };
      await request(app.server).post("/auth/register").send(hrCredentials).expect(201);
      const login = await request(app.server).post("/auth/login").send(hrCredentials).expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      const currencies = await request(app.server)
        .get("/currencies")
        .set("Authorization", authorization)
        .expect(200);
      expect(currencies.body.data.map((c: { code: string }) => c.code)).toEqual(
        expect.arrayContaining(["USD", "INR", "JPY", "KWD"]),
      );

      const suffix = randomUUID().slice(0, 6).toUpperCase();
      const hraCode = `HRA_${suffix}`;
      const createdHra = await request(app.server)
        .post("/salary-components")
        .set("Authorization", authorization)
        .send({
          code: hraCode.toLowerCase(),
          name: "House Rent Allowance",
          category: "EARNING",
          calculationType: "PERCENTAGE",
          percentageBasis: "BASIC",
          defaultValue: "20",
          isProratable: true,
        })
        .expect(201);
      const hraId: string = createdHra.body.data.id;
      expect(createdHra.body.data.code).toBe(hraCode);

      await request(app.server)
        .post("/salary-components")
        .set("Authorization", authorization)
        .send({
          code: hraCode,
          name: "Duplicate HRA",
          category: "EARNING",
          calculationType: "PERCENTAGE",
          percentageBasis: "BASIC",
          defaultValue: "25",
        })
        .expect(409);

      const employee = await transaction.employee.create({
        data: {
          employeeCode: `EMP-SC-${suffix}`,
          email: `sc-${suffix.toLowerCase()}@acme.test`,
          fullName: "Snapshot Owner",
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
          currencyCode: "INR",
          effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
          components: {
            create: {
              componentId: hraId,
              componentCode: hraCode,
              componentName: "House Rent Allowance",
              category: "EARNING",
              calculationType: "PERCENTAGE",
              percentageBasis: "BASIC",
              isProratable: true,
              value: "20",
              sortOrder: 1,
            },
          },
        },
        include: { components: true },
      });

      const updatedMaster = await request(app.server)
        .patch(`/salary-components/${hraId}`)
        .set("Authorization", authorization)
        .send({ name: "Updated Housing Allowance", defaultValue: "30", isProratable: false })
        .expect(200);
      expect(updatedMaster.body.data.name).toBe("Updated Housing Allowance");
      expect(updatedMaster.body.data.defaultValue).toBe("30");

      const snapshotAfterEdit = await transaction.salaryStructureComponent.findUniqueOrThrow({
        where: { id: structure.components[0].id },
      });
      expect(snapshotAfterEdit.componentName).toBe("House Rent Allowance");
      expect(snapshotAfterEdit.value.toString()).toBe("20");
      expect(snapshotAfterEdit.isProratable).toBe(true);
    } finally {
      await app.close();
    }
  });
});

it("enforces database CHECK constraints on salary_components (BR-11, BR-13)", async () => {
  await withDatabaseTransaction(async (transaction) => {
    const suffix = randomUUID().slice(0, 6).toUpperCase();
    await expect(
      transaction.salaryComponent.create({
        data: {
          code: `DB_GROSS_${suffix}`,
          name: "Invalid Gross Earning",
          category: "EARNING",
          calculationType: "PERCENTAGE",
          percentageBasis: "GROSS",
          defaultValue: "10",
        },
      }),
    ).rejects.toThrow();

    await expect(
      transaction.salaryComponent.create({
        data: {
          code: `DB_NOBASIS_${suffix}`,
          name: "Invalid No Basis",
          category: "DEDUCTION",
          calculationType: "PERCENTAGE",
          percentageBasis: null,
          defaultValue: "10",
        },
      }),
    ).rejects.toThrow();
  });
});

async function withDatabaseTransaction(verify: (transaction: Prisma.TransactionClient) => Promise<void>) {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) {
    throw new Error("TEST_DATABASE_URL is required for integration tests");
  }
  const database = createDatabase(connectionString);
  const rollback = new Error("Rollback synthetic salary component fixtures");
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
