export interface SessionAccount {
  id: string;
  email: string;
}

export interface CreateSessionInput {
  id: string;
  userId: string;
  expiresAt: Date;
  refreshTokenHash: string;
}

export interface StoredSessionRecord {
  id: string;
  account: SessionAccount;
  expiresAt: Date;
  revokedAt: Date | null;
}

export type RotateRefreshTokenResult =
  | { status: "INVALID" }
  | { status: "REUSE_DETECTED" }
  | { status: "ROTATED"; sessionId: string; account: SessionAccount; expiresAt: Date };

export interface SessionRepository {
  createSession(input: CreateSessionInput): Promise<void>;
  findSessionById(sessionId: string): Promise<StoredSessionRecord | null>;
  rotateRefreshToken(params: {
    tokenHash: string;
    nextTokenHash: string;
    now: Date;
  }): Promise<RotateRefreshTokenResult>;
  revokeBySessionId(sessionId: string, revokedAt: Date): Promise<void>;
  revokeByRefreshTokenHash?(tokenHash: string, revokedAt: Date): Promise<boolean>;
}

export interface SessionDependencies {
  repository: SessionRepository;
  accessTokenService: {
    sign(
      payload: { userId: string; email: string; sessionId: string; expiresAt: Date },
      issuedAt: Date,
    ): Promise<string>;
    verify(
      token: string,
      now: Date,
    ): Promise<{ userId: string; email: string; sessionId: string; jti: string; expiresAt: Date }>;
  };
  now(): Date;
  generateToken(): string;
  accessTokenLifetimeMs?: number;
  sessionLifetimeMs?: number;
}
