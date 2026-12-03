import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { generateEd25519KeyPairPem, JoseAccessTokenService } from "../../src/auth/infrastructure/jose-access-token.service.js";
import { SessionService } from "../../src/auth/services/session.service.js";
import type { SessionRepository, StoredSessionRecord } from "../../src/auth/services/session.types.js";

async function createAccessTokenService() {
  const keys = await generateEd25519KeyPairPem();
  return new JoseAccessTokenService({
    ...keys,
    keyId: "acme-ed25519-1",
    issuer: "acme-salary-api",
    audience: "acme-salary-web",
  });
}

describe("HR JWT and refresh sessions", () => {
  it("creates a 15-minute EdDSA JWT and an eight-hour hashed refresh token", async () => {
    const accessTokenService = await createAccessTokenService();
    const createSession = vi.fn<SessionRepository["createSession"]>().mockResolvedValue(undefined);
    const now = new Date("2026-12-02T00:00:00.000Z");

    const service = new SessionService({
      repository: {
        createSession,
        findSessionById: vi.fn(),
        rotateRefreshToken: vi.fn(),
        revokeBySessionId: vi.fn(),
      },
      accessTokenService,
      now: () => now,
      generateToken: () => "synthetic-refresh-token-1234567890123456789",
    });

    const created = await service.create({ id: "11111111-1111-4111-8111-111111111111", email: "hr@example.test" });

    expect(created.token.split(".")).toHaveLength(3);
    expect(created.refreshToken).toBe("synthetic-refresh-token-1234567890123456789");
    expect(created.accessExpiresAt).toStrictEqual(new Date("2026-12-02T00:15:00.000Z"));
    expect(created.expiresAt).toStrictEqual(new Date("2026-12-02T08:00:00.000Z"));

    expect(createSession).toHaveBeenCalledExactlyOnceWith({
      id: expect.any(String),
      userId: "11111111-1111-4111-8111-111111111111",
      expiresAt: new Date("2026-12-02T08:00:00.000Z"),
      refreshTokenHash: createHash("sha256")
        .update("synthetic-refresh-token-1234567890123456789")
        .digest("hex"),
    });
  });

  it("authenticates an active JWT and rejects expired, revoked, or missing sessions", async () => {
    const accessTokenService = await createAccessTokenService();
    let currentTime = new Date("2026-12-02T00:00:00.000Z");
    const sessions = new Map<string, StoredSessionRecord>();

    const service = new SessionService({
      repository: {
        async createSession(input) {
          sessions.set(input.id, {
            id: input.id,
            account: { id: input.userId, email: "hr@example.test" },
            expiresAt: input.expiresAt,
            revokedAt: null,
          });
        },
        async findSessionById(sessionId) {
          return sessions.get(sessionId) ?? null;
        },
        rotateRefreshToken: vi.fn(),
        async revokeBySessionId(sessionId, revokedAt) {
          const existing = sessions.get(sessionId);
          if (existing) {
            existing.revokedAt = revokedAt;
          }
        },
      },
      accessTokenService,
      now: () => currentTime,
      generateToken: () => "synthetic-refresh-token-1234567890123456789",
    });

    const created = await service.create({ id: "11111111-1111-4111-8111-111111111111", email: "hr@example.test" });

    currentTime = new Date("2026-12-02T00:14:59.999Z");
    const authenticated = await service.authenticate(created.token);
    expect(authenticated.account).toStrictEqual({ id: "11111111-1111-4111-8111-111111111111", email: "hr@example.test" });
    expect(authenticated.expiresAt).toStrictEqual(new Date("2026-12-02T08:00:00.000Z"));

    currentTime = new Date("2026-12-02T00:15:00.000Z");
    await expect(service.authenticate(created.token)).rejects.toMatchObject({ code: "INVALID_SESSION" });

    currentTime = new Date("2026-12-02T00:01:00.000Z");
    await service.revokeBySessionId(authenticated.sessionId);
    await expect(service.authenticate(created.token)).rejects.toMatchObject({ code: "INVALID_SESSION" });
  });

  it("rotates refresh tokens within the 8-hour cap and revokes the family on reuse", async () => {
    const accessTokenService = await createAccessTokenService();
    let currentTime = new Date("2026-12-02T00:00:00.000Z");
    let sequence = 0;
    const sessions = new Map<string, StoredSessionRecord>();
    const refreshTokens = new Map<string, { sessionId: string; expiresAt: Date; usedAt: Date | null }>();

    const service = new SessionService({
      repository: {
        async createSession(input) {
          sessions.set(input.id, {
            id: input.id,
            account: { id: input.userId, email: "hr@example.test" },
            expiresAt: input.expiresAt,
            revokedAt: null,
          });
          refreshTokens.set(input.refreshTokenHash, {
            sessionId: input.id,
            expiresAt: input.expiresAt,
            usedAt: null,
          });
        },
        async findSessionById(sessionId) {
          return sessions.get(sessionId) ?? null;
        },
        async rotateRefreshToken({ tokenHash, nextTokenHash, now }) {
          const record = refreshTokens.get(tokenHash);
          if (!record) {
            return { status: "INVALID" };
          }
          const session = sessions.get(record.sessionId);
          if (!session || session.revokedAt !== null || session.expiresAt <= now || record.expiresAt <= now) {
            return { status: "INVALID" };
          }
          if (record.usedAt !== null) {
            session.revokedAt = now;
            return { status: "REUSE_DETECTED" };
          }
          record.usedAt = now;
          refreshTokens.set(nextTokenHash, {
            sessionId: session.id,
            expiresAt: session.expiresAt,
            usedAt: null,
          });
          return {
            status: "ROTATED",
            sessionId: session.id,
            account: session.account,
            expiresAt: session.expiresAt,
          };
        },
        async revokeBySessionId(sessionId, revokedAt) {
          const existing = sessions.get(sessionId);
          if (existing) {
            existing.revokedAt = revokedAt;
          }
        },
      },
      accessTokenService,
      now: () => currentTime,
      generateToken: () => String(++sequence).padEnd(43, "r"),
    });

    const initial = await service.create({ id: "11111111-1111-4111-8111-111111111111", email: "hr@example.test" });

    currentTime = new Date("2026-12-02T07:55:00.000Z");
    const rotated = await service.refresh(initial.refreshToken);
    expect(rotated.refreshToken).not.toBe(initial.refreshToken);
    expect(rotated.expiresAt).toStrictEqual(new Date("2026-12-02T08:00:00.000Z"));
    expect(rotated.accessExpiresAt).toStrictEqual(new Date("2026-12-02T08:00:00.000Z"));

    await expect(service.authenticate(rotated.token)).resolves.toMatchObject({
      account: { id: "11111111-1111-4111-8111-111111111111", email: "hr@example.test" },
    });

    await expect(service.refresh(initial.refreshToken)).rejects.toMatchObject({ code: "INVALID_SESSION" });
    await expect(service.authenticate(rotated.token)).rejects.toMatchObject({ code: "INVALID_SESSION" });
    await expect(service.refresh(rotated.refreshToken)).rejects.toMatchObject({ code: "INVALID_SESSION" });
  });
});
