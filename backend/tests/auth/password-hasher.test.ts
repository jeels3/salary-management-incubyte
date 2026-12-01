import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../../src/auth/services/password-hasher.js";

describe("password hashing", () => {
  it("should produce different hashes for the same password and verify both", async () => {
    const password = "Synthetic-HR-password-123";
    const first = await hashPassword(password);
    const second = await hashPassword(password);

    expect(first).not.toBe(second);
    expect(first).not.toContain(password);
    await expect(verifyPassword(password, first)).resolves.toBe(true);
    await expect(verifyPassword(password, second)).resolves.toBe(true);
    await expect(verifyPassword("wrong-password", first)).resolves.toBe(false);
  }, 20_000);

  it("should reject a malformed stored hash", async () => {
    await expect(verifyPassword("password", "scrypt-v1:bad:hash")).resolves.toBe(false);
  });
});
