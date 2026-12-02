import { createHash, randomUUID } from "node:crypto";
import request from "supertest";
import { expect, it } from "vitest";
import { createDatabase } from "../../src/db.js";
import { buildApp } from "../../src/app.js";
import { createAuthenticationServices } from "../../src/auth/authentication.js";
import type { Prisma } from "../../src/generated/prisma/client.js";
import { PrismaRegistrationRepository } from "../../src/auth/repositories/prisma-registration.repository.js";
import { PrismaSessionRepository } from "../../src/auth/repositories/prisma-session.repository.js";

it("registers, logs in and revokes a persisted PostgreSQL session (FR-09, BR-65, BR-66)", async () => {
  await withDatabaseTransaction(async (transaction) => {
    let instant = new Date("2026-12-02T00:00:00Z");
    const authentication = createAuthenticationServices(transaction, () => instant);
    const app = buildApp({ authentication });
    await app.ready();
    try {
      const email = `hr-${randomUUID()}@example.test`;
      const credentials = { email, password: "HrPass1!" };
      await request(app.server).post("/auth/register").send(credentials).expect(201);
      const storedAccount = await transaction.hrUser.findUniqueOrThrow({ where: { email } });
      expect(storedAccount.passwordHash).toMatch(/^scrypt-v1:/);
      expect(storedAccount.passwordHash).not.toContain(credentials.password);
      await request(app.server).post("/auth/register").send(credentials).expect(409);
      await request(app.server).post("/auth/login")
        .send({ ...credentials, password: "incorrect" }).expect(401);
      const login = await request(app.server).post("/auth/login").send(credentials).expect(200);
      const token: string = login.body.data.token;
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const tokenHash = createHash("sha256").update(token).digest("hex");
      const storedSession = await transaction.session.findUniqueOrThrow({ where: { tokenHash } });
      expect(storedSession.userId).toBe(storedAccount.id);
      expect(storedSession.tokenHash).not.toBe(token);
      expect(storedSession.expiresAt).toStrictEqual(new Date("2026-12-02T08:00:00Z"));
      const authorization = `Bearer ${token}`;
      const profile = await request(app.server).get("/auth/me").set("Authorization", authorization).expect(200);
      expect(profile.body).toStrictEqual({ data: { id: storedAccount.id, email } });
      instant = new Date("2026-12-02T08:00:00Z");
      await request(app.server).get("/auth/me").set("Authorization", authorization).expect(401);
      instant = new Date("2026-12-02T00:00:01Z");
      await request(app.server).post("/auth/logout").set("Authorization", authorization).expect(204);
      expect(await transaction.session.findUnique({ where: { tokenHash } })).toBeNull();
      await request(app.server).get("/auth/me").set("Authorization", authorization).expect(401);
    } finally {
      await app.close();
    }
  });
});

it("keeps one account when duplicate inserts race (BR-66)", async () => {
  await withDatabaseTransaction(async (transaction) => {
    const repository = new PrismaRegistrationRepository(transaction);
    const account = { email: `duplicate-${randomUUID()}@example.test`, passwordHash: "synthetic-hash" };
    const results = await Promise.all([repository.create(account), repository.create(account)]);
    expect(results.filter((result) => result !== null)).toHaveLength(1);
    expect(results.filter((result) => result === null)).toHaveLength(1);
    expect(await transaction.hrUser.count({ where: { email: account.email } })).toBe(1);
  });
});

it("rejects sessions for nonexistent HR accounts through a foreign-key constraint (BR-66)", async () => {
  await withDatabaseTransaction(async (transaction) => {
    const repository = new PrismaSessionRepository(transaction);
    await expect(repository.save({
      userId: randomUUID(),
      tokenHash: "synthetic-orphan-session-hash",
      expiresAt: new Date("2026-12-02T08:00:00Z"),
    })).rejects.toMatchObject({ code: "P2003" });
  });
});

async function withDatabaseTransaction(verify: (transaction: Prisma.TransactionClient) => Promise<void>) {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) { throw new Error("TEST_DATABASE_URL is required for integration tests"); }
  const database = createDatabase(connectionString);
  const rollback = new Error("Rollback synthetic authentication fixtures");
  try {
    await database.$transaction(async (transaction) => {
      await verify(transaction);
      throw rollback;
    }, { timeout: 25_000 });
  } catch (error) {
    if (error !== rollback) { throw error; }
  } finally {
    await database.$disconnect();
  }
}
