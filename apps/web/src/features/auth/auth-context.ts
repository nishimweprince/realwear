import { createContext, useContext } from "react";
import type { SessionUser } from "../../api/types";

export interface LoginInput {
  organizationSlug: string;
  email: string;
  password: string;
}

export interface AuthContextValue {
  initializing: boolean;
  user: SessionUser | null;
  login: (input: LoginInput) => Promise<void>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
