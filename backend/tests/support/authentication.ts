import { RegistrationService } from "../../src/auth/services/register.service.js";
import { LoginService } from "../../src/auth/services/login.service.js";
import { SessionService } from "../../src/auth/services/session.service.js";
import { meetsPasswordPolicy } from "../../src/auth/services/password-policy.js";
import type { StoredSession } from "../../src/auth/services/session.types.js";

export function createTestAuthentication() {
  const accounts = new Map<string, { id: string; email: string; passwordHash: string }>();
  const sessions = new Map<string, StoredSession>();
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
  const sessionService = new SessionService({
    repository: {
      async save(session) { sessions.set(session.tokenHash, session); },
      async findByTokenHash(hash) {
        const session = sessions.get(hash);
        const account = [...accounts.values()].find((user) => user.id === session?.userId);
        return session && account ? {
          expiresAt: session.expiresAt,
          account: { id: account.id, email: account.email },
        } : null;
      },
      async revoke(hash) { sessions.delete(hash); },
    },
    now: () => currentTime,
    generateToken: () => String(++tokenSequence).padEnd(43, "x"),
  });
  return {
    authentication: { registration, login, sessions: sessionService },
    setTime: (instant: string) => { currentTime = new Date(instant); },
  };
}
