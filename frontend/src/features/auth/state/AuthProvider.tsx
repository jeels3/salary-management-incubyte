
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { AuthApi } from "../api/auth-api";
import type { AuthSession, Credentials } from "../schemas/auth.schemas";
import { AuthContext } from "./auth-context";
import { AuthApiError } from "../api/auth-error";

export function AuthProvider({ api, children }: { api: AuthApi; children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [sessionNotice, setSessionNotice] = useState("");

  useEffect(() => {
    if (!session) { return; }
    const expiresAt = Date.parse(session.expiresAt);
    const maximumTimerDelay = 2_147_483_647;
    const remaining = () => Math.min(Math.max(expiresAt - Date.now(), 0), maximumTimerDelay);
    let timer = window.setTimeout(checkExpiry, remaining());
    function checkExpiry() {
      window.clearTimeout(timer);
      if (Date.now() >= expiresAt) {
        setSessionNotice("Your session has expired. Please sign in again.");
        setSession(null);
      } else {
        timer = window.setTimeout(checkExpiry, remaining());
      }
    }
    window.addEventListener("focus", checkExpiry);
    document.addEventListener("visibilitychange", checkExpiry);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", checkExpiry);
      document.removeEventListener("visibilitychange", checkExpiry);
    };
  }, [session]);

  async function signIn(credentials: Credentials) {
    const createdSession = await api.login(credentials);
    const account = await api.getAccount(createdSession.token);
    if (Date.parse(createdSession.expiresAt) <= Date.now()) {
      throw new AuthApiError(401, "Your session has expired. Please sign in again.");
    }
    setSessionNotice("");
    setSession({ ...createdSession, account });
  }

  async function signOut() {
    if (!session) { return; }
    try {
      await api.logout(session.token);
    } catch (error) {
      if (!(error instanceof AuthApiError) || error.status !== 401) { throw error; }
    }
    setSession(null);
    setSessionNotice("");
  }

  function expireSession() {
    setSessionNotice("Your session has expired. Please sign in again.");
    setSession(null);
  }

  return (
    <AuthContext.Provider value={{ api, session, sessionNotice, signIn, signOut, expireSession }}>
      {children}
    </AuthContext.Provider>
  );
}
