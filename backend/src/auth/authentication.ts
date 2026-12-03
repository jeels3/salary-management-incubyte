import { randomBytes } from "node:crypto";
import type { PrismaClient } from "../generated/prisma/client.js";
import { createRegistrationService } from "./registration.js";
import {
  generateEd25519KeyPairPem,
  JoseAccessTokenService,
  type JoseAccessTokenConfig,
} from "./infrastructure/jose-access-token.service.js";
import { PrismaLoginRepository } from "./repositories/prisma-login.repository.js";
import { PrismaSessionRepository } from "./repositories/prisma-session.repository.js";
import { LoginService } from "./services/login.service.js";
import { verifyPassword } from "./services/password-hasher.js";
import { meetsPasswordPolicy } from "./services/password-policy.js";
import { SessionService } from "./services/session.service.js";
import type { AuthenticationServices } from "./http/authentication.types.js";

export type JwtConfig = JoseAccessTokenConfig;

export function createAuthenticationServices(
  database: Pick<PrismaClient, "hrUser" | "session" | "refreshToken"> & {
    $transaction?: PrismaClient["$transaction"];
  },
  now: () => Date = () => new Date(),
  jwtConfig?: JwtConfig,
): AuthenticationServices {
  const accessTokenService = new JoseAccessTokenService(
    jwtConfig ?? (async () => ({
      ...(await generateEd25519KeyPairPem()),
      keyId: "acme-ed25519-1",
      issuer: "acme-salary-api",
      audience: "acme-salary-web",
    })),
  );

  return {
    registration: createRegistrationService(database, meetsPasswordPolicy),
    login: new LoginService({ repository: new PrismaLoginRepository(database), verifyPassword }),
    sessions: new SessionService({
      repository: new PrismaSessionRepository(database),
      accessTokenService,
      now,
      generateToken: () => randomBytes(32).toString("base64url"),
    }),
  };
}
