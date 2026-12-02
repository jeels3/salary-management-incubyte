import { createHash } from "node:crypto";
import type { SessionDependencies } from "./session.types.js";

export class SessionError extends Error {
  readonly code = "INVALID_SESSION";

  constructor() {
    super("A valid session is required");
    this.name = "SessionError";
  }
}

export class SessionService {
  constructor(private readonly dependencies: SessionDependencies) {}

  async create(userId: string) {
    const token = this.dependencies.generateToken();
    const sessionLifetimeMilliseconds = 8 * 60 * 60 * 1000;
    const expiresAt = new Date(this.dependencies.now().getTime() + sessionLifetimeMilliseconds);
    await this.dependencies.repository.save({
      tokenHash: this.hashToken(token), userId, expiresAt,
    });
    return { token, expiresAt };
  }

  async authenticate(token: string) {
    const session = await this.dependencies.repository.findByTokenHash(this.hashToken(token));
    if (session === null || session.expiresAt.getTime() <= this.dependencies.now().getTime()) {
      throw new SessionError();
    }
    return { account: session.account, expiresAt: session.expiresAt };
  }

  async revoke(token: string): Promise<void> {
    await this.dependencies.repository.revoke(this.hashToken(token));
  }

  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }
}
