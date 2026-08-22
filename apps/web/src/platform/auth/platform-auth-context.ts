import { createContext, useContext } from "react";
import type { PlatformUserIdentity } from "../types";

export interface PlatformAuthContextValue {
  initializing: boolean;
  user: PlatformUserIdentity | null;
  setAuthenticated: (accessToken: string, user: PlatformUserIdentity) => void;
  logout: () => Promise<void>;
}

export const PlatformAuthContext =
  createContext<PlatformAuthContextValue | null>(null);

export function usePlatformAuth() {
  const value = useContext(PlatformAuthContext);
  if (!value) throw new Error("PlatformAuthProvider is missing");
  return value;
}
