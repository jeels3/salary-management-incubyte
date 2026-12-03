import { describe, expect, it, vi } from "vitest";
import { LoginService } from "../../src/auth/services/login.service.js";
import type { LoginDependencies, LoginRepository } from "../../src/auth/services/login.types.js";

describe("HR login credential verification", () => {
  it("rejects an unknown HR email with invalid credentials (AC-09.2)", async () => {
    const findByEmail = vi.fn<LoginRepository["findByEmail"]>().mockResolvedValue(null);
    const verifyPassword = vi.fn<LoginDependencies["verifyPassword"]>();
    const service = new LoginService({
      repository: { findByEmail },
      verifyPassword,
    });

    await expect(service.login({
      email: "unknown@example.test",
      password: "Synthetic-HR-password-123",
    })).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    expect(findByEmail).toHaveBeenCalledExactlyOnceWith("unknown@example.test");
    expect(verifyPassword).not.toHaveBeenCalled();
  });

  it("verifies valid credentials and returns only the public account (AC-09.1, BR-65)", async () => {
    const account = {
      id: "hr-user-1",
      email: "hr@example.test",
      passwordHash: "synthetic-stored-hash",
    };
    const findByEmail = vi.fn<LoginRepository["findByEmail"]>().mockResolvedValue(account);
    const verifyPassword = vi.fn<LoginDependencies["verifyPassword"]>().mockResolvedValue(true);
    const service = new LoginService({ repository: { findByEmail }, verifyPassword });

    await expect(service.login({
      email: account.email,
      password: "Synthetic-HR-password-123",
    })).resolves.toStrictEqual({ id: account.id, email: account.email });
    expect(verifyPassword).toHaveBeenCalledExactlyOnceWith(
      "Synthetic-HR-password-123",
      account.passwordHash,
    );
  });

  it("rejects an incorrect password with invalid credentials (AC-09.2)", async () => {
    const findByEmail = vi.fn<LoginRepository["findByEmail"]>().mockResolvedValue({
      id: "hr-user-1",
      email: "hr@example.test",
      passwordHash: "synthetic-stored-hash",
    });
    const verifyPassword = vi.fn<LoginDependencies["verifyPassword"]>().mockResolvedValue(false);
    const service = new LoginService({ repository: { findByEmail }, verifyPassword });

    await expect(service.login({
      email: "hr@example.test",
      password: "incorrect-password",
    })).rejects.toMatchObject({
      code: "INVALID_CREDENTIALS",
      message: "Invalid email or password",
    });
  });
});
