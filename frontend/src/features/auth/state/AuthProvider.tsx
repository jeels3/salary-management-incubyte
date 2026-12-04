
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { registerUnauthorizedHandler } from "../../../shared/api/query-client";
import type { AuthApi } from "../api/auth-api";
import type { AuthSession, Credentials } from "../schemas/auth.schemas";
import { AuthContext } from "./auth-context";
import { AuthApiError } from "../api/auth-error";

export function AuthProvider({ api, children }: { api: AuthApi; children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    api.getSession().then(
      (restoredSession) => {
        if (cancelled) { return; }
        if (Date.parse(restoredSession.expiresAt) > Date.now()) {
          setSession(restoredSession);
        }
        setIsLoading(false);
      },
      () => {
        if (cancelled) { return; }
        setSession(null);
        setIsLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [api]);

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

  const signIn = useCallback(async (credentials: Credentials) => {
    await api.login(credentials);
    const verifiedSession = await api.getSession();
    if (Date.parse(verifiedSession.expiresAt) <= Date.now()) {
      throw new AuthApiError(401, "Your session has expired. Please sign in again.");
    }
    queryClient.clear();
    setSessionNotice("");
    setSession(verifiedSession);
  }, [api, queryClient]);

  const signOut = useCallback(async () => {
    if (!session) { return; }
    try {
      await api.logout();
    } catch (error) {
      if (!(error instanceof AuthApiError) || error.status !== 401) { throw error; }
    }
    queryClient.clear();
    setSession(null);
    setSessionNotice("");
  }, [api, queryClient, session]);

  const expireSession = useCallback(() => {
    queryClient.clear();
    setSessionNotice("Your session has expired. Please sign in again.");
    setSession(null);
  }, [queryClient]);

  useEffect(
    () => registerUnauthorizedHandler(queryClient, expireSession),
    [expireSession, queryClient],
  );

  const contextValue = useMemo(
    () => ({ api, session, isLoading, sessionNotice, signIn, signOut, expireSession }),
    [api, session, isLoading, sessionNotice, signIn, signOut, expireSession],
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}
