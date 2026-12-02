import { z } from "zod";
import { accountResponseSchema, sessionResponseSchema } from "../schemas/auth.schemas";
import type { Credentials } from "../schemas/auth.schemas";
import { AuthApiError, readAuthResponse } from "./auth-error";

export function createAuthApi(fetchRequest: typeof fetch = fetch) {
  async function request<T>(path: string, schema: z.ZodType<T>, options: RequestInit) {
    let response: Response;
    try {
      response = await fetchRequest(`/api/auth/${path}`, { ...options, cache: "no-store", credentials: "omit" });
    } catch {
      throw new AuthApiError(0, "We couldn't reach ACME. Check your connection and try again.");
    }
    const payload = response.status === 204 ? null : await readAuthResponse(response);
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new AuthApiError(502, "We received an unexpected response. Please try again.");
    }
    return parsed.data;
  }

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
    async getAccount(token: string) {
      return (await request("me", accountResponseSchema, { headers: { Authorization: `Bearer ${token}` } })).data;
    },
    async logout(token: string) {
      await request("logout", z.null(), { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    },
  };
}

export type AuthApi = ReturnType<typeof createAuthApi>;
