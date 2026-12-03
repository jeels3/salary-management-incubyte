import type { PrismaClient } from "../../generated/prisma/client.js";
import type { LoginRepository } from "../services/login.types.js";

export class PrismaLoginRepository implements LoginRepository {
  constructor(private readonly database: Pick<PrismaClient, "hrUser">) {}

  async findByEmail(email: string) {
    return this.database.hrUser.findUnique({
      where: { email },
      select: { id: true, email: true, passwordHash: true },
    });
  }
}
