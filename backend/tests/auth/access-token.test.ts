import { exportPKCS8, exportSPKI, generateKeyPair, SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { JoseAccessTokenService } from "../../src/auth/infrastructure/jose-access-token.service.js";

describe("EdDSA JWT access tokens", () => {
  it("signs and verifies an EdDSA access token and rejects tampering, wrong claims, and expiry", async () => {
    const primaryKeys = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
    const otherKeys = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
    const privateKeyPem = await exportPKCS8(primaryKeys.privateKey);
    const publicKeyPem = await exportSPKI(primaryKeys.publicKey);
    const otherPublicKeyPem = await exportSPKI(otherKeys.publicKey);

    const service = new JoseAccessTokenService({
      privateKeyPem,
      publicKeyPem,
      keyId: "acme-ed25519-1",
      issuer: "acme-salary-api",
      audience: "acme-salary-web",
    });

    const issuedAt = new Date("2026-12-02T00:00:00.000Z");
    const expiresAt = new Date("2026-12-02T00:15:00.000Z");
    const token = await service.sign(
      {
        userId: "11111111-1111-4111-8111-111111111111",
        email: "hr@example.test",
        sessionId: "22222222-2222-4222-8222-222222222222",
        expiresAt,
      },
      issuedAt,
    );

    expect(token.split(".")).toHaveLength(3);

    const verified = await service.verify(token, new Date("2026-12-02T00:14:59.999Z"));
    expect(verified).toStrictEqual({
      userId: "11111111-1111-4111-8111-111111111111",
      email: "hr@example.test",
      sessionId: "22222222-2222-4222-8222-222222222222",
      jti: expect.any(String),
      expiresAt,
    });

    await expect(service.verify(token, expiresAt)).rejects.toThrow();

    const parts = token.split(".");
    const tampered = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -2)}aa`;
    await expect(service.verify(tampered, issuedAt)).rejects.toThrow();

    const otherKeyService = new JoseAccessTokenService({
      privateKeyPem,
      publicKeyPem: otherPublicKeyPem,
      keyId: "acme-ed25519-1",
      issuer: "acme-salary-api",
      audience: "acme-salary-web",
    });
    await expect(otherKeyService.verify(token, issuedAt)).rejects.toThrow();

    const wrongAudienceToken = await new SignJWT({ email: "hr@example.test", sid: "22222222-2222-4222-8222-222222222222" })
      .setProtectedHeader({ alg: "EdDSA", kid: "acme-ed25519-1" })
      .setSubject("11111111-1111-4111-8111-111111111111")
      .setIssuer("acme-salary-api")
      .setAudience("wrong-audience")
      .setJti("33333333-3333-4333-8333-333333333333")
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiresAt)
      .sign(primaryKeys.privateKey);
    await expect(service.verify(wrongAudienceToken, issuedAt)).rejects.toThrow();
  });
});
