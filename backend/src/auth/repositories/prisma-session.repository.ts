import type { PrismaClient } from "../../generated/prisma/client.js";
import type {
  CreateSessionInput,
  RotateRefreshTokenResult,
  SessionRepository,
  StoredSessionRecord,
} from "../services/session.types.js";

type SessionTables = Pick<PrismaClient, "session" | "refreshToken">;
type SessionDatabase = SessionTables & {
  $transaction?: PrismaClient["$transaction"];
};

export class PrismaSessionRepository implements SessionRepository {
  constructor(private readonly database: SessionDatabase) {}

  private async runInTransaction<T>(fn: (tx: SessionTables) => Promise<T>): Promise<T> {
    if (typeof this.database.$transaction === "function") {
      return this.database.$transaction((tx) => fn(tx));
    }
    return fn(this.database);
  }

  async createSession(input: CreateSessionInput): Promise<void> {
    await this.runInTransaction(async (tx) => {
      await tx.session.create({
        data: {
          id: input.id,
          userId: input.userId,
          expiresAt: input.expiresAt,
        },
      });
      await tx.refreshToken.create({
        data: {
          tokenHash: input.refreshTokenHash,
          sessionId: input.id,
          expiresAt: input.expiresAt,
        },
      });
    });
  }

  async findSessionById(sessionId: string): Promise<StoredSessionRecord | null> {
    const session = await this.database.session.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        expiresAt: true,
        revokedAt: true,
        user: { select: { id: true, email: true } },
      },
    });
    if (!session) {
      return null;
    }
    return {
      id: session.id,
      expiresAt: session.expiresAt,
      revokedAt: session.revokedAt,
      account: session.user,
    };
  }

  async rotateRefreshToken(params: {
    tokenHash: string;
    nextTokenHash: string;
    now: Date;
  }): Promise<RotateRefreshTokenResult> {
    return this.runInTransaction(async (tx) => {
      const existing = await tx.refreshToken.findUnique({
        where: { tokenHash: params.tokenHash },
        select: {
          tokenHash: true,
          expiresAt: true,
          usedAt: true,
          session: {
            select: {
              id: true,
              expiresAt: true,
              revokedAt: true,
              user: { select: { id: true, email: true } },
            },
          },
        },
      });

      if (!existing) {
        return { status: "INVALID" };
      }

      const { session } = existing;
      if (
        session.revokedAt !== null ||
        session.expiresAt.getTime() <= params.now.getTime() ||
        existing.expiresAt.getTime() <= params.now.getTime()
      ) {
        return { status: "INVALID" };
      }

      if (existing.usedAt !== null) {
        await tx.session.updateMany({
          where: { id: session.id, revokedAt: null },
          data: { revokedAt: params.now },
        });
        return { status: "REUSE_DETECTED" };
      }

      const marked = await tx.refreshToken.updateMany({
        where: { tokenHash: params.tokenHash, usedAt: null },
        data: { usedAt: params.now },
      });
      if (marked.count === 0) {
        await tx.session.updateMany({
          where: { id: session.id, revokedAt: null },
          data: { revokedAt: params.now },
        });
        return { status: "REUSE_DETECTED" };
      }

      await tx.refreshToken.create({
        data: {
          tokenHash: params.nextTokenHash,
          sessionId: session.id,
          expiresAt: session.expiresAt,
        },
      });

      return {
        status: "ROTATED",
        sessionId: session.id,
        account: session.user,
        expiresAt: session.expiresAt,
      };
    });
  }

  async revokeBySessionId(sessionId: string, revokedAt: Date): Promise<void> {
    await this.database.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt },
    });
  }

  async revokeByRefreshTokenHash(tokenHash: string, revokedAt: Date): Promise<boolean> {
    const existing = await this.database.refreshToken.findUnique({
      where: { tokenHash },
      select: { sessionId: true },
    });
    if (!existing) {
      return false;
    }
    const updated = await this.database.session.updateMany({
      where: { id: existing.sessionId, revokedAt: null },
      data: { revokedAt },
    });
    return updated.count > 0;
  }
}
