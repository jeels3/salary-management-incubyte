import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AuthenticationServices } from "./authentication.types.js";
import {
  buildAuthCookies,
  buildClearedAuthCookies,
  readRefreshCookie,
  shouldUseSecureCookie,
} from "./session-cookie.js";
import { SessionError } from "../services/session.service.js";

const credentialsSchema = z.strictObject({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

const refreshBodySchema = z.strictObject({
  refreshToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});

function extractRefreshToken(body: unknown, cookieHeader: string | undefined): string {
  if (body !== undefined && body !== null) {
    const parsed = refreshBodySchema.parse(body);
    return parsed.refreshToken;
  }
  const cookieToken = readRefreshCookie(cookieHeader);
  if (!cookieToken || !/^[A-Za-z0-9_-]{43}$/.test(cookieToken)) {
    throw new SessionError();
  }
  return cookieToken;
}

export function registerAuthenticationRoutes(app: FastifyInstance, services: AuthenticationServices) {
  app.post("/auth/register", { config: { public: true } }, async (incoming, reply) => {
    const credentials = credentialsSchema.parse(incoming.body);
    const account = await services.registration.register(credentials);
    return reply.status(201).send({ data: account });
  });

  app.post("/auth/login", { config: { public: true } }, async (incoming, reply) => {
    const credentials = credentialsSchema.parse(incoming.body);
    const account = await services.login.login(credentials);
    const session = await services.sessions.create(account);
    reply.header(
      "Set-Cookie",
      buildAuthCookies(
        { accessToken: session.token, refreshToken: session.refreshToken },
        shouldUseSecureCookie(incoming),
      ),
    );
    return {
      data: {
        account,
        token: session.token,
        refreshToken: session.refreshToken,
        accessExpiresAt: session.accessExpiresAt.toISOString(),
        expiresAt: session.expiresAt.toISOString(),
      },
    };
  });

  app.post("/auth/refresh", { config: { public: true } }, async (incoming, reply) => {
    const refreshToken = extractRefreshToken(incoming.body, incoming.headers.cookie);
    const refreshed = await services.sessions.refresh(refreshToken);
    reply.header(
      "Set-Cookie",
      buildAuthCookies(
        { accessToken: refreshed.token, refreshToken: refreshed.refreshToken },
        shouldUseSecureCookie(incoming),
      ),
    );
    return {
      data: {
        account: refreshed.account,
        token: refreshed.token,
        refreshToken: refreshed.refreshToken,
        accessExpiresAt: refreshed.accessExpiresAt.toISOString(),
        expiresAt: refreshed.expiresAt.toISOString(),
      },
    };
  });

  app.get("/auth/me", async (incoming) => ({ data: incoming.hrAccount }));

  app.get("/auth/session", async (incoming) => ({
    data: {
      account: incoming.hrAccount,
      expiresAt: incoming.sessionExpiresAt?.toISOString() ?? null,
    },
  }));

  app.post("/auth/logout", async (incoming, reply) => {
    if (incoming.sessionId === null) {
      throw new SessionError();
    }
    await services.sessions.revokeBySessionId(incoming.sessionId);
    reply.header("Set-Cookie", buildClearedAuthCookies(shouldUseSecureCookie(incoming)));
    return reply.status(204).send();
  });
}
