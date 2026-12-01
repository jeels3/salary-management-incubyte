import { beforeEach, describe, expect, it, vi } from "vitest";
import { RegistrationService } from "../../src/auth/services/register.service.js";

describe("HR registration service", () => {
  const credentials = {
    email: "hr@example.test",
    password: "Example-hr-password-123",
  };

  const emailExists = vi.fn<(email: string) => Promise<boolean>>();
  const create = vi.fn<(user: { email: string; passwordHash: string }) =>
    Promise<{ id: string; email: string } | null>>();
  const hashPassword = vi.fn<(password: string) => Promise<string>>();
  const service = new RegistrationService({
    repository: { emailExists, create },
    hashPassword,
    meetsPasswordPolicy: (password: string) => password.length >= 12,
  });
  const user = { id: "hr-user-1", email: credentials.email };

  beforeEach(() => {
    emailExists.mockReset().mockResolvedValue(false);
    create.mockReset().mockResolvedValue(user);
    hashPassword.mockReset().mockResolvedValue("test-password-hash");
  });

  it("should reject an empty email", async () => {
    await expect(service.register({ ...credentials, email: "" }))
      .rejects.toMatchObject({ code: "EMAIL_REQUIRED" });
  });

  it("should reject an invalid email format", async () => {
    await expect(service.register({ ...credentials, email: "invalid-email" }))
      .rejects.toMatchObject({ code: "INVALID_EMAIL" });
  });

  it("should reject a duplicate email", async () => {
    emailExists.mockResolvedValueOnce(true);

    await expect(service.register(credentials))
      .rejects.toMatchObject({ code: "EMAIL_ALREADY_REGISTERED" });
    expect(emailExists).toHaveBeenCalledWith(credentials.email);
    expect(create).not.toHaveBeenCalled();
  });

  it("should reject an empty password", async () => {
    await expect(service.register({ ...credentials, password: "" }))
      .rejects.toMatchObject({ code: "PASSWORD_REQUIRED" });
  });

  it("should reject a password that does not meet the policy", async () => {
    await expect(service.register({ ...credentials, password: "a" }))
      .rejects.toMatchObject({ code: "PASSWORD_POLICY_VIOLATION" });
  });

  it("should normalize email, store the hash, and return the public account", async () => {
    const account = await service.register({
      ...credentials,
      email: " HR@Example.Test ",
    });

    expect(emailExists).toHaveBeenCalledWith(credentials.email);
    expect(hashPassword).toHaveBeenCalledWith(credentials.password);
    expect(create).toHaveBeenCalledExactlyOnceWith({
      email: credentials.email,
      passwordHash: "test-password-hash",
    });
    expect(account).toStrictEqual(user);
  });

  it("should reject a duplicate detected at insert time", async () => {
    create.mockResolvedValueOnce(null);

    await expect(service.register(credentials))
      .rejects.toMatchObject({ code: "EMAIL_ALREADY_REGISTERED" });
    expect(create).toHaveBeenCalledOnce();
  });

  it("should avoid inserting an account when hashing fails", async () => {
    const failure = new Error("Hashing failed");
    hashPassword.mockRejectedValueOnce(failure);

    await expect(service.register(credentials)).rejects.toBe(failure);
    expect(create).not.toHaveBeenCalled();
  });
});
