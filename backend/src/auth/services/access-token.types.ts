export interface AccessTokenPayload {
  userId: string;
  email: string;
  sessionId: string;
  expiresAt: Date;
}

export interface VerifiedAccessToken {
  userId: string;
  email: string;
  sessionId: string;
  jti: string;
  expiresAt: Date;
}

export interface AccessTokenService {
  sign(payload: AccessTokenPayload, issuedAt: Date): Promise<string>;
  verify(token: string, now: Date): Promise<VerifiedAccessToken>;
}
