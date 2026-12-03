import {
  generateEd25519KeyPairPem,
  JoseAccessTokenService,
} from "../../src/auth/infrastructure/jose-access-token.service.js";
import { RegistrationService } from "../../src/auth/services/register.service.js";
import { LoginService } from "../../src/auth/services/login.service.js";
import { SessionService } from "../../src/auth/services/session.service.js";
import { meetsPasswordPolicy } from "../../src/auth/services/password-policy.js";
import type { StoredSessionRecord } from "../../src/auth/services/session.types.js";

const sharedTestKeyPairPromise = generateEd25519KeyPairPem();

export function createTestAuthentication() {
  const accounts = new Map<string, { id: string; email: string; passwordHash: string }>();
  const sessions = new Map<string, StoredSessionRecord>();
  const refreshTokens = new Map<string, { sessionId: string; expiresAt: Date; usedAt: Date | null }>();
  let currentTime = new Date("2026-12-02T00:00:00Z");
  let tokenSequence = 0;

  const registration = new RegistrationService({
    repository: {
      async emailExists(email) { return accounts.has(email); },
      async create(account) {
        if (accounts.has(account.email)) { return null; }
        const stored = { ...account, id: `hr-user-${accounts.size + 1}` };
        accounts.set(account.email, stored);
        return { id: stored.id, email: stored.email };
      },
    },
    hashPassword: async (password) => `synthetic-hash:${password}`,
    meetsPasswordPolicy,
  });

  const login = new LoginService({
    repository: { async findByEmail(email) { return accounts.get(email) ?? null; } },
    verifyPassword: async (password, hash) => hash === `synthetic-hash:${password}`,
  });

  const accessTokenService = new JoseAccessTokenService(async () => ({
    ...(await sharedTestKeyPairPromise),
    keyId: "acme-ed25519-test",
    issuer: "acme-salary-api",
    audience: "acme-salary-web",
  }));

  const sessionService = new SessionService({
    repository: {
      async createSession(input) {
        const account = [...accounts.values()].find((user) => user.id === input.userId);
        if (!account) {
          throw new Error(`Unknown userId ${input.userId}`);
        }
        sessions.set(input.id, {
          id: input.id,
          account: { id: account.id, email: account.email },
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
    generateToken: () => String(++tokenSequence).padEnd(43, "x"),
  });

  return {
    authentication: { registration, login, sessions: sessionService },
    setTime: (instant: string) => { currentTime = new Date(instant); },
  };
}
