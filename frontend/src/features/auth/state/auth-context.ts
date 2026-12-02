import { createContext, useContext } from "react";
import type { AuthApi } from "../api/auth-api";
import type { AuthSession, Credentials } from "../schemas/auth.schemas";

export interface AuthContextValue {
  api: AuthApi;
  session: AuthSession | null;
  isLoading: boolean;
  sessionNotice: string;
  signIn(credentials: Credentials): Promise<void>;
  signOut(): Promise<void>;
  expireSession(): void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) { throw new Error("Authentication provider is required"); }
  return value;
}
