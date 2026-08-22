import { useEffect, useMemo, useState, type ReactNode } from "react";
import { usePlatformSessionStore } from "../../stores/platform-session-store";
import { platformApi } from "../client";
import type { PlatformUserIdentity } from "../types";
import {
  PlatformAuthContext,
  type PlatformAuthContextValue,
} from "./platform-auth-context";

let platformBootstrap: Promise<{
  accessToken: string;
  user: PlatformUserIdentity;
}> | null = null;

export function PlatformAuthProvider({ children }: { children: ReactNode }) {
  const [initializing, setInitializing] = useState(
    window.location.pathname.startsWith("/platform"),
  );
  const user = usePlatformSessionStore((state) => state.user);
  const setSession = usePlatformSessionStore((state) => state.setSession);
  const clearSession = usePlatformSessionStore((state) => state.clearSession);

  useEffect(() => {
    if (!window.location.pathname.startsWith("/platform")) return;
    let current = true;
    platformBootstrap ??= platformApi
      .post<{ accessToken: string; user: PlatformUserIdentity }>(
        "/platform/auth/refresh",
      )
      .then(({ data }) => data);
    platformBootstrap
      .then((data) => current && setSession(data.accessToken, data.user))
      .catch(() => current && clearSession())
      .finally(() => current && setInitializing(false));
    return () => {
      current = false;
    };
  }, [clearSession, setSession]);

  const value = useMemo<PlatformAuthContextValue>(
    () => ({
      initializing,
      user,
      setAuthenticated: setSession,
      logout: async () => {
        try {
          await platformApi.post("/platform/auth/logout");
        } finally {
          clearSession();
        }
      },
    }),
    [clearSession, initializing, setSession, user],
  );
  return (
    <PlatformAuthContext.Provider value={value}>
      {children}
    </PlatformAuthContext.Provider>
  );
}
