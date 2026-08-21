import { create } from "zustand";
import type { CallRingPayload } from "../api/types";

export type DeviceGatewayStatus =
  "idle" | "connecting" | "online" | "reconnecting" | "revoked" | "closed";

export type DeviceRing = CallRingPayload & { expiresAt: string };

interface DeviceSessionState {
  status: DeviceGatewayStatus;
  accessToken: string | null;
  accessTokenExpiresAt: string | null;
  ring: DeviceRing | null;
  activeCallId: string | null;
  activeCallMode: CallRingPayload["mode"] | null;
  setAccessToken: (token: string, expiresAt: string) => void;
  setStatus: (status: DeviceGatewayStatus) => void;
  setRing: (ring: DeviceRing | null) => void;
  setActiveCall: (
    id: string | null,
    mode?: CallRingPayload["mode"] | null,
  ) => void;
  setActiveCallId: (id: string | null) => void;
  reset: () => void;
}

const initialState = {
  status: "idle" as const,
  accessToken: null,
  accessTokenExpiresAt: null,
  ring: null,
  activeCallId: null,
  activeCallMode: null,
};

export const useDeviceSessionStore = create<DeviceSessionState>((set) => ({
  ...initialState,
  setAccessToken: (accessToken, accessTokenExpiresAt) =>
    set({ accessToken, accessTokenExpiresAt }),
  setStatus: (status) => set({ status }),
  setRing: (ring) => set({ ring }),
  setActiveCall: (activeCallId, activeCallMode = null) =>
    set({ activeCallId, activeCallMode }),
  setActiveCallId: (activeCallId) =>
    set((state) => ({
      activeCallId,
      activeCallMode: activeCallId ? state.activeCallMode : null,
    })),
  reset: () => set(initialState),
}));
