import { create } from "zustand";
import type { PlatformUserIdentity } from "../platform/types";

interface PlatformSessionState {
  accessToken: string | null;
  user: PlatformUserIdentity | null;
  setSession: (accessToken: string, user: PlatformUserIdentity) => void;
  clearSession: () => void;
}

export const usePlatformSessionStore = create<PlatformSessionState>((set) => ({
  accessToken: null,
  user: null,
  setSession: (accessToken, user) => set({ accessToken, user }),
  clearSession: () => set({ accessToken: null, user: null }),
}));
