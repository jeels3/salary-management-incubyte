export interface RegistrationCredentials {
  email: string;
  password: string;
}

export interface RegisteredAccount {
  id: string;
  email: string;
}

export interface RegistrationRepository {
  emailExists(email: string): Promise<boolean>;
  create(user: { email: string; passwordHash: string }): Promise<RegisteredAccount | null>;
}

export interface RegistrationDependencies {
  repository: RegistrationRepository;
  hashPassword(password: string): Promise<string>;
  meetsPasswordPolicy(password: string): boolean;
}

export type RegistrationErrorCode =
  | "EMAIL_REQUIRED"
  | "INVALID_EMAIL"
  | "PASSWORD_REQUIRED"
  | "PASSWORD_POLICY_VIOLATION"
  | "EMAIL_ALREADY_REGISTERED";
