import { randomUUID } from "node:crypto";
import { exportPKCS8, exportSPKI, generateKeyPair, importPKCS8, importSPKI, jwtVerify, SignJWT } from "jose";
import type { AccessTokenPayload, AccessTokenService, VerifiedAccessToken } from "../services/access-token.types.js";

export interface JoseAccessTokenConfig {
  privateKeyPem: string;
  publicKeyPem: string;
  keyId: string;
  issuer: string;
  audience: string;
}

export type JoseAccessTokenConfigSource =
  | JoseAccessTokenConfig
  | (() => Promise<JoseAccessTokenConfig>);

type CryptoKeyLike = Awaited<ReturnType<typeof importPKCS8>>;

function normalizePem(pem: string): string {
  return pem.replace(/\\n/g, "\n").trim();
}

export async function generateEd25519KeyPairPem(): Promise<{ privateKeyPem: string; publicKeyPem: string }> {
  const { privateKey, publicKey } = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
  return {
    privateKeyPem: await exportPKCS8(privateKey),
    publicKeyPem: await exportSPKI(publicKey),
  };
}

export class JoseAccessTokenService implements AccessTokenService {
  private resolvedConfigPromise: Promise<JoseAccessTokenConfig> | null = null;
  private privateKeyPromise: Promise<CryptoKeyLike> | null = null;
  private publicKeyPromise: Promise<CryptoKeyLike> | null = null;

  constructor(private readonly configSource: JoseAccessTokenConfigSource) {}

  private getConfig(): Promise<JoseAccessTokenConfig> {
    this.resolvedConfigPromise ??= typeof this.configSource === "function"
      ? this.configSource()
      : Promise.resolve(this.configSource);
    return this.resolvedConfigPromise;
  }

  private async getPrivateKey(): Promise<CryptoKeyLike> {
    if (!this.privateKeyPromise) {
      this.privateKeyPromise = this.getConfig().then((config) =>
        importPKCS8(normalizePem(config.privateKeyPem), "EdDSA"),
      );
    }
    return this.privateKeyPromise;
  }

  private async getPublicKey(): Promise<CryptoKeyLike> {
    if (!this.publicKeyPromise) {
      this.publicKeyPromise = this.getConfig().then((config) =>
        importSPKI(normalizePem(config.publicKeyPem), "EdDSA"),
      );
    }
    return this.publicKeyPromise;
  }

  async sign(payload: AccessTokenPayload, issuedAt: Date): Promise<string> {
    const [config, privateKey] = await Promise.all([this.getConfig(), this.getPrivateKey()]);
    const issuedAtSeconds = Math.floor(issuedAt.getTime() / 1000);
    const expiresAtSeconds = Math.floor(payload.expiresAt.getTime() / 1000);

    return new SignJWT({
      email: payload.email,
      sid: payload.sessionId,
    })
      .setProtectedHeader({ alg: "EdDSA", typ: "JWT", kid: config.keyId })
      .setSubject(payload.userId)
      .setIssuer(config.issuer)
      .setAudience(config.audience)
      .setJti(randomUUID())
      .setIssuedAt(issuedAtSeconds)
      .setExpirationTime(expiresAtSeconds)
      .sign(privateKey);
  }

  async verify(token: string, now: Date): Promise<VerifiedAccessToken> {
    const [config, publicKey] = await Promise.all([this.getConfig(), this.getPublicKey()]);
    const { payload } = await jwtVerify(token, publicKey, {
      algorithms: ["EdDSA"],
      issuer: config.issuer,
      audience: config.audience,
      currentDate: now,
      clockTolerance: 0,
      requiredClaims: ["sub", "jti", "exp", "iat"],
    });

    if (
      typeof payload.sub !== "string" ||
      payload.sub === "" ||
      typeof payload.email !== "string" ||
      payload.email === "" ||
      typeof payload.sid !== "string" ||
      payload.sid === "" ||
      typeof payload.jti !== "string" ||
      payload.jti === "" ||
      typeof payload.exp !== "number"
    ) {
      throw new Error("Invalid access token claims");
    }

    return {
      userId: payload.sub,
      email: payload.email,
      sessionId: payload.sid,
      jti: payload.jti,
      expiresAt: new Date(payload.exp * 1000),
    };
  }
}
