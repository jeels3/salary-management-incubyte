export interface StoredSession {
  tokenHash: string;
  userId: string;
  expiresAt: Date;
}

export interface SessionAccount {
  id: string;
  email: string;
}

export interface SessionRepository {
  save(session: StoredSession): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<{
    expiresAt: Date;
    account: SessionAccount;
  } | null>;
  revoke(tokenHash: string): Promise<void>;
}

export interface SessionDependencies {
  repository: SessionRepository;
  now(): Date;
  generateToken(): string;
}
