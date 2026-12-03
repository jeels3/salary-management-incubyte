import { createHash, randomUUID } from "node:crypto";
import request from "supertest";
import { expect, it } from "vitest";
import { createDatabase } from "../../src/db.js";
import { buildApp } from "../../src/app.js";
import { createAuthenticationServices } from "../../src/auth/authentication.js";
import type { Prisma } from "../../src/generated/prisma/client.js";
import { PrismaRegistrationRepository } from "../../src/auth/repositories/prisma-registration.repository.js";
import { PrismaSessionRepository } from "../../src/auth/repositories/prisma-session.repository.js";

it("registers, logs in with EdDSA JWT, rotates refresh tokens, and revokes PostgreSQL session (FR-09, BR-65, BR-66)", async () => {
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
      const refreshToken: string = login.body.data.refreshToken;
      expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
      expect(refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/);

      const tokenHash = createHash("sha256").update(refreshToken).digest("hex");
      const storedRefresh = await transaction.refreshToken.findUniqueOrThrow({
        where: { tokenHash },
        include: { session: true },
      });
      expect(storedRefresh.session.userId).toBe(storedAccount.id);
      expect(storedRefresh.tokenHash).not.toBe(refreshToken);
      expect(storedRefresh.session.expiresAt).toStrictEqual(new Date("2026-12-02T08:00:00Z"));
      expect(storedRefresh.session.revokedAt).toBeNull();

      const authorization = `Bearer ${token}`;
      const profile = await request(app.server).get("/auth/me").set("Authorization", authorization).expect(200);
      expect(profile.body).toStrictEqual({ data: { id: storedAccount.id, email } });

      instant = new Date("2026-12-02T00:15:00Z");
      await request(app.server).get("/auth/me").set("Authorization", authorization).expect(401);

      const refreshed = await request(app.server)
        .post("/auth/refresh")
        .send({ refreshToken })
        .expect(200);
      const rotatedToken: string = refreshed.body.data.token;
      const rotatedAuthorization = `Bearer ${rotatedToken}`;
      await request(app.server).get("/auth/me").set("Authorization", rotatedAuthorization).expect(200);

      const spentRefresh = await transaction.refreshToken.findUniqueOrThrow({ where: { tokenHash } });
      expect(spentRefresh.usedAt).toStrictEqual(instant);

      instant = new Date("2026-12-02T00:15:01Z");
      await request(app.server).post("/auth/logout").set("Authorization", rotatedAuthorization).expect(204);
      const revokedSession = await transaction.session.findUniqueOrThrow({ where: { id: storedRefresh.sessionId } });
      expect(revokedSession.revokedAt).toStrictEqual(instant);
      await request(app.server).get("/auth/me").set("Authorization", rotatedAuthorization).expect(401);
      await request(app.server)
        .post("/auth/refresh")
        .send({ refreshToken: refreshed.body.data.refreshToken })
        .expect(401);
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
    await expect(repository.createSession({
      id: randomUUID(),
      userId: randomUUID(),
      refreshTokenHash: "synthetic-orphan-session-hash",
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
