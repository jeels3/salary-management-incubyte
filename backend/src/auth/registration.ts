import type { PrismaClient } from "../generated/prisma/client.js";
import { PrismaRegistrationRepository } from "./repositories/prisma-registration.repository.js";
import { hashPassword } from "./services/password-hasher.js";
import { RegistrationService } from "./services/register.service.js";
import type { RegistrationDependencies } from "./services/registration.types.js";

export function createRegistrationService(
  database: Pick<PrismaClient, "hrUser">,
  meetsPasswordPolicy: RegistrationDependencies["meetsPasswordPolicy"],
): RegistrationService {
  return new RegistrationService({
    repository: new PrismaRegistrationRepository(database),
    hashPassword,
    meetsPasswordPolicy,
  });
}
