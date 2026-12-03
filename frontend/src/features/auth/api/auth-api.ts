import { z } from "zod";
import { createApiClient } from "../../../shared/api/api-client";
import { accountResponseSchema, sessionResponseSchema } from "../schemas/auth.schemas";
import type { Credentials } from "../schemas/auth.schemas";
import { AuthApiError, authErrorMessages } from "./auth-error";

export function createAuthApi(fetchRequest: typeof fetch = fetch) {
  const request = createApiClient({
    fetchRequest,
    baseUrl: "/api/auth/",
    errorMessages: authErrorMessages,
    createError: (status, _code, message) => new AuthApiError(status, message),
  });

  function credentialOptions(credentials: Credentials): RequestInit {
    return {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: credentials.email.trim().toLowerCase(), password: credentials.password }),
    };
  }

  return {
    async register(credentials: Credentials) {
      return (await request("register", accountResponseSchema, credentialOptions(credentials))).data;
    },
    async login(credentials: Credentials) {
      return (await request("login", sessionResponseSchema, credentialOptions(credentials))).data;
    },
    async refresh() {
      return (await request("refresh", sessionResponseSchema, { method: "POST" })).data;
    },
    async getSession() {
      return (await request("session", sessionResponseSchema, { method: "GET" })).data;
    },
    async logout() {
      await request("logout", z.null(), { method: "POST" });
    },
  };
}

export type AuthApi = ReturnType<typeof createAuthApi>;
