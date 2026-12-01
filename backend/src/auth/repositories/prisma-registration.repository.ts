import type { PrismaClient } from "../../generated/prisma/client.js";
import type { RegistrationRepository } from "../services/registration.types.js";

export class PrismaRegistrationRepository implements RegistrationRepository {
  constructor(private readonly database: Pick<PrismaClient, "hrUser">) {}

  async emailExists(email: string): Promise<boolean> {
    const account = await this.database.hrUser.findUnique({
      where: { email },
      select: { id: true },
    });
    return account !== null;
  }

  async create(user: { email: string; passwordHash: string }) {
    const [account] = await this.database.hrUser.createManyAndReturn({
      data: [user],
      select: { id: true, email: true },
      skipDuplicates: true,
    });
    return account ?? null;
  }
}
