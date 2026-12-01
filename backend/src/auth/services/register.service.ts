import type {
  RegisteredAccount,
  RegistrationCredentials,
  RegistrationDependencies,
  RegistrationErrorCode,
} from "./registration.types.js";

export class RegistrationError extends Error {
  constructor(readonly code: RegistrationErrorCode) {
    super(code);
    this.name = "RegistrationError";
  }
}

export class RegistrationService {
  constructor(private readonly dependencies: RegistrationDependencies) {}

  async register(credentials: RegistrationCredentials): Promise<RegisteredAccount> {
    const { repository, hashPassword, meetsPasswordPolicy } = this.dependencies;
    const email = credentials.email.trim().toLowerCase();
    const { password } = credentials;

    if (email === "") {
      throw new RegistrationError("EMAIL_REQUIRED");
    }
    if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) {
      throw new RegistrationError("INVALID_EMAIL");
    }
    if (password === "") {
      throw new RegistrationError("PASSWORD_REQUIRED");
    }
    if (!meetsPasswordPolicy(password)) {
      throw new RegistrationError("PASSWORD_POLICY_VIOLATION");
    }
    if (await repository.emailExists(email)) {
      throw new RegistrationError("EMAIL_ALREADY_REGISTERED");
    }

    const passwordHash = await hashPassword(password);
    const account = await repository.create({ email, passwordHash });
    if (account === null) {
      throw new RegistrationError("EMAIL_ALREADY_REGISTERED");
    }

    return { id: account.id, email: account.email };
  }
}
