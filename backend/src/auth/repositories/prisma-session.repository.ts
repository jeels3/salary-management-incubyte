import type { PrismaClient } from "../../generated/prisma/client.js";
import type { SessionRepository, StoredSession } from "../services/session.types.js";

export class PrismaSessionRepository implements SessionRepository {
  constructor(private readonly database: Pick<PrismaClient, "session">) {}

  async save(session: StoredSession): Promise<void> {
    await this.database.session.create({ data: session });
  }

  async findByTokenHash(tokenHash: string) {
    const session = await this.database.session.findUnique({
      where: { tokenHash },
      select: { expiresAt: true, user: { select: { id: true, email: true } } },
    });
    return session ? { expiresAt: session.expiresAt, account: session.user } : null;
  }

  async revoke(tokenHash: string): Promise<void> {
    await this.database.session.deleteMany({ where: { tokenHash } });
  }
}
