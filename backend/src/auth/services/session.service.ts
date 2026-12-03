import { createHash, randomUUID } from "node:crypto";
import type { SessionAccount, SessionDependencies } from "./session.types.js";

const DEFAULT_ACCESS_TOKEN_LIFETIME_MS = 15 * 60 * 1000;
const DEFAULT_SESSION_LIFETIME_MS = 8 * 60 * 60 * 1000;

export class SessionError extends Error {
  readonly code = "INVALID_SESSION";

  constructor() {
    super("A valid session is required");
    this.name = "SessionError";
  }
}

export class SessionService {
  constructor(private readonly dependencies: SessionDependencies) {}

  async create(account: SessionAccount) {
    const now = this.dependencies.now();
    const sessionId = randomUUID();
    const refreshToken = this.dependencies.generateToken();
    const sessionLifetimeMs = this.dependencies.sessionLifetimeMs ?? DEFAULT_SESSION_LIFETIME_MS;
    const accessLifetimeMs = this.dependencies.accessTokenLifetimeMs ?? DEFAULT_ACCESS_TOKEN_LIFETIME_MS;

    const expiresAt = new Date(now.getTime() + sessionLifetimeMs);
    const accessExpiresAt = new Date(Math.min(now.getTime() + accessLifetimeMs, expiresAt.getTime()));

    await this.dependencies.repository.createSession({
      id: sessionId,
      userId: account.id,
      expiresAt,
      refreshTokenHash: this.hashToken(refreshToken),
    });

    const token = await this.dependencies.accessTokenService.sign(
      { userId: account.id, email: account.email, sessionId, expiresAt: accessExpiresAt },
      now,
    );

    return { token, refreshToken, accessExpiresAt, expiresAt };
  }

  async authenticate(accessToken: string) {
    const now = this.dependencies.now();
    let verified;
    try {
      verified = await this.dependencies.accessTokenService.verify(accessToken, now);
    } catch {
      throw new SessionError();
    }

    const session = await this.dependencies.repository.findSessionById(verified.sessionId);
    if (session === null || session.revokedAt !== null || session.expiresAt.getTime() <= now.getTime()) {
      throw new SessionError();
    }

    return {
      sessionId: verified.sessionId,
      account: session.account,
      expiresAt: session.expiresAt,
      accessExpiresAt: verified.expiresAt,
    };
  }

  async refresh(refreshToken: string) {
    const now = this.dependencies.now();
    const nextRefreshToken = this.dependencies.generateToken();
    const rotated = await this.dependencies.repository.rotateRefreshToken({
      tokenHash: this.hashToken(refreshToken),
      nextTokenHash: this.hashToken(nextRefreshToken),
      now,
    });

    if (rotated.status !== "ROTATED") {
      throw new SessionError();
    }

    const accessLifetimeMs = this.dependencies.accessTokenLifetimeMs ?? DEFAULT_ACCESS_TOKEN_LIFETIME_MS;
    const accessExpiresAt = new Date(Math.min(now.getTime() + accessLifetimeMs, rotated.expiresAt.getTime()));
    const token = await this.dependencies.accessTokenService.sign(
      {
        userId: rotated.account.id,
        email: rotated.account.email,
        sessionId: rotated.sessionId,
        expiresAt: accessExpiresAt,
      },
      now,
    );

    return {
      account: rotated.account,
      token,
      refreshToken: nextRefreshToken,
      accessExpiresAt,
      expiresAt: rotated.expiresAt,
    };
  }

  async revokeBySessionId(sessionId: string): Promise<void> {
    await this.dependencies.repository.revokeBySessionId(sessionId, this.dependencies.now());
  }

  async revokeByRefreshToken(refreshToken: string): Promise<boolean> {
    if (!this.dependencies.repository.revokeByRefreshTokenHash) {
      return false;
    }
    return this.dependencies.repository.revokeByRefreshTokenHash(
      this.hashToken(refreshToken),
      this.dependencies.now(),
    );
  }

  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }
}
