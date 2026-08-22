import { create } from "zustand";
import type { CallEndedPayload, CallRingPayload } from "../api/types";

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
  callEndNotice: CallEndedPayload | null;
  setAccessToken: (token: string, expiresAt: string) => void;
  setStatus: (status: DeviceGatewayStatus) => void;
  setRing: (ring: DeviceRing | null) => void;
  setActiveCall: (
    id: string | null,
    mode?: CallRingPayload["mode"] | null,
  ) => void;
  setActiveCallId: (id: string | null) => void;
  handleCallEnded: (payload: CallEndedPayload) => void;
  dismissCallEndNotice: () => void;
  reset: () => void;
}

const initialState = {
  status: "idle" as const,
  accessToken: null,
  accessTokenExpiresAt: null,
  ring: null,
  activeCallId: null,
  activeCallMode: null,
  callEndNotice: null,
};

export const useDeviceSessionStore = create<DeviceSessionState>((set) => ({
  ...initialState,
  setAccessToken: (accessToken, accessTokenExpiresAt) =>
    set({ accessToken, accessTokenExpiresAt }),
  setStatus: (status) => set({ status }),
  setRing: (ring) =>
    set({ ring, ...(ring ? { callEndNotice: null } : undefined) }),
  setActiveCall: (activeCallId, activeCallMode = null) =>
    set({
      activeCallId,
      activeCallMode,
      ...(activeCallId ? { callEndNotice: null } : undefined),
    }),
  setActiveCallId: (activeCallId) =>
    set((state) => ({
      activeCallId,
      activeCallMode: activeCallId ? state.activeCallMode : null,
    })),
  handleCallEnded: (payload) =>
    set((state) => {
      const activeCallMatches = state.activeCallId === payload.callId;
      const ringMatches = state.ring?.callId === payload.callId;
      if (!activeCallMatches && !ringMatches) return state;
      return {
        activeCallId: activeCallMatches ? null : state.activeCallId,
        activeCallMode: activeCallMatches ? null : state.activeCallMode,
        ring: ringMatches ? null : state.ring,
        callEndNotice: payload,
      };
    }),
  dismissCallEndNotice: () => set({ callEndNotice: null }),
  reset: () => set(initialState),
}));
