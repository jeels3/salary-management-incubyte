import type { RegistrationService } from "../services/register.service.js";
import type { LoginService } from "../services/login.service.js";
import type { SessionService } from "../services/session.service.js";
import type { SessionAccount } from "../services/session.types.js";

declare module "fastify" {
  interface FastifyContextConfig {
    public?: boolean;
  }
  interface FastifyRequest {
    hrAccount: SessionAccount | null;
    sessionId: string | null;
    sessionToken: string | null;
    sessionExpiresAt: Date | null;
  }
}

export interface AuthenticationServices {
  registration: Pick<RegistrationService, "register">;
  login: Pick<LoginService, "login">;
  sessions: Pick<SessionService, "create" | "authenticate" | "refresh" | "revokeBySessionId">;
}
