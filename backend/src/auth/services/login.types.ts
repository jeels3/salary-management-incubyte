export interface LoginCredentials {
  email: string;
  password: string;
}

export interface LoginAccount {
  id: string;
  email: string;
}

export interface LoginRepository {
  findByEmail(email: string): Promise<(LoginAccount & { passwordHash: string }) | null>;
}

export interface LoginDependencies {
  repository: LoginRepository;
  verifyPassword(password: string, passwordHash: string): Promise<boolean>;
}
