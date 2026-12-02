import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AuthenticationServices } from "./authentication.types.js";
import { buildClearedSessionCookie, buildSessionCookie, shouldUseSecureCookie } from "./session-cookie.js";
import { SessionError } from "../services/session.service.js";

const credentialsSchema = z.strictObject({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

export function registerAuthenticationRoutes(app: FastifyInstance, services: AuthenticationServices) {
  app.post("/auth/register", { config: { public: true } }, async (incoming, reply) => {
    const credentials = credentialsSchema.parse(incoming.body);
    const account = await services.registration.register(credentials);
    return reply.status(201).send({ data: account });
  });
  app.post("/auth/login", { config: { public: true } }, async (incoming, reply) => {
    const credentials = credentialsSchema.parse(incoming.body);
    const account = await services.login.login(credentials);
    const session = await services.sessions.create(account.id);
    reply.header("Set-Cookie", buildSessionCookie(session.token, shouldUseSecureCookie(incoming)));
    return { data: { account, ...session } };
  });
  app.get("/auth/me", async (incoming) => ({ data: incoming.hrAccount }));
  app.get("/auth/session", async (incoming) => ({
    data: {
      account: incoming.hrAccount,
      expiresAt: incoming.sessionExpiresAt?.toISOString() ?? null,
    },
  }));
  app.post("/auth/logout", async (incoming, reply) => {
    if (incoming.sessionToken === null) {
      throw new SessionError();
    }
    await services.sessions.revoke(incoming.sessionToken);
    reply.header("Set-Cookie", buildClearedSessionCookie(shouldUseSecureCookie(incoming)));
    return reply.status(204).send();
  });
}
