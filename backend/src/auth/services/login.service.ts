import type { LoginAccount, LoginCredentials, LoginDependencies } from "./login.types.js";

export class LoginError extends Error {
  readonly code = "INVALID_CREDENTIALS";

  constructor() {
    super("Invalid email or password");
    this.name = "LoginError";
  }
}

export class LoginService {
  constructor(private readonly dependencies: LoginDependencies) {}

  async login(credentials: LoginCredentials): Promise<LoginAccount> {
    const account = await this.dependencies.repository.findByEmail(credentials.email);
    if (account === null) {
      throw new LoginError();
    }
    const passwordMatches = await this.dependencies.verifyPassword(credentials.password, account.passwordHash);
    if (!passwordMatches) {
      throw new LoginError();
    }
    return { id: account.id, email: account.email };
  }
}
