import { beforeEach, describe, expect, it, vi } from "vitest";
import { register } from "../../src/auth/services/register.service.js";

describe("HR registration service", () => {
  const credentials = {
    email: "hr@example.test",
    password: "Example-hr-password-123",
  };

  const emailExists = vi.fn<(email: string) => Promise<boolean>>();
  const repository = { emailExists };

  beforeEach(() => {
    emailExists.mockReset().mockResolvedValue(false);
  });

  it("should reject an empty email", async () => {
    await expect(register({ ...credentials, email: "" }, repository))
      .rejects.toMatchObject({ code: "EMAIL_REQUIRED" });
  });

  it("should reject an invalid email format", async () => {
    await expect(register({ ...credentials, email: "invalid-email" }, repository))
      .rejects.toMatchObject({ code: "INVALID_EMAIL" });
  });

  it("should reject a duplicate email", async () => {
    emailExists.mockResolvedValueOnce(true);

    await expect(register(credentials, repository))
      .rejects.toMatchObject({ code: "EMAIL_ALREADY_REGISTERED" });
    expect(emailExists).toHaveBeenCalledWith(credentials.email);
  });

  it("should reject an empty password", async () => {
    await expect(register({ ...credentials, password: "" }, repository))
      .rejects.toMatchObject({ code: "PASSWORD_REQUIRED" });
  });

  it("should reject a password that does not meet the policy", async () => {
    await expect(register({ ...credentials, password: "a" }, repository))
      .rejects.toMatchObject({ code: "PASSWORD_POLICY_VIOLATION" });
  });
});
