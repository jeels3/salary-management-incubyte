export class AuthApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "AuthApiError";
  }
}

export const authErrorMessages: Readonly<Record<string, string>> = {
  EMAIL_ALREADY_REGISTERED: "An account with this email already exists. Sign in instead.",
  INVALID_CREDENTIALS: "The email or password is incorrect.",
  INVALID_SESSION: "Your session has expired. Please sign in again.",
  PASSWORD_POLICY_VIOLATION: "Use at least 8 characters with uppercase, lowercase, a number and a symbol.",
  INVALID_REQUEST: "Please check your email and password.",
};

export function authErrorMessage(error: unknown): string {
  return error instanceof AuthApiError ? error.message : "Something went wrong. Please try again.";
}
