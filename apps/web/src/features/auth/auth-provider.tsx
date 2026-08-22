import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../../api/client";
import type { SessionUser } from "../../api/types";
import { useSessionStore } from "../../stores/session-store";
import { AuthContext, type AuthContextValue } from "./auth-context";

let bootstrapRefresh: Promise<{
  accessToken: string;
  user: SessionUser;
}> | null = null;

function restoreSession() {
  bootstrapRefresh ??= api
    .post<{ accessToken: string; user: SessionUser }>("/auth/refresh")
    .then(({ data }) => data);
  return bootstrapRefresh;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [initializing, setInitializing] = useState(
    !window.location.pathname.startsWith("/platform"),
  );
  const user = useSessionStore((state) => state.user);
  const setSession = useSessionStore((state) => state.setSession);
  const clearSession = useSessionStore((state) => state.clearSession);

  useEffect(() => {
    if (window.location.pathname.startsWith("/platform")) return;
    let current = true;
    restoreSession()
      .then((data) => {
        if (current) setSession(data.accessToken, data.user);
      })
      .catch(() => {
        if (current) clearSession();
      })
      .finally(() => {
        if (current) setInitializing(false);
      });
    return () => {
      current = false;
    };
  }, [clearSession, setSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      initializing,
      user,
      login: async (input) => {
        const { data } = await api.post<{
          accessToken: string;
          user: SessionUser;
        }>("/auth/login", input);
        setSession(data.accessToken, data.user);
      },
      logout: async () => {
        try {
          await api.post("/auth/logout");
        } finally {
          clearSession();
        }
      },
    }),
    [clearSession, initializing, setSession, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
