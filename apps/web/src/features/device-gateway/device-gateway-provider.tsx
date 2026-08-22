import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { deviceApi } from "../../api/client";
import type {
  CallEndedPayload,
  CallRingPayload,
  DeviceAccessToken,
  DeviceGatewayEventMessage,
} from "../../api/types";
import { useDeviceSessionStore } from "../../stores/device-session-store";
import {
  clearDeviceCredential,
  readDeviceCredential,
  type StoredDeviceCredential,
} from "../device-setup/device-credential-store";
import { DeviceGatewayClient } from "./device-gateway-client";
import {
  DeviceGatewayContext,
  type DeviceGatewayContextValue,
} from "./device-gateway-context";

type WebSocketConstructor = new (url: string) => WebSocket;

function gatewayBaseUrl(apiUrl: string) {
  const url = new URL(apiUrl, window.location.origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = url.pathname.replace(/\/api\/v1\/?$/, "");
  url.pathname = `${url.pathname.replace(/\/$/, "")}/device-gateway`;
  url.search = "";
  url.hash = "";
  return url.toString();
}

function isCallEndedPayload(
  payload: Record<string, unknown>,
): payload is Record<string, unknown> & CallEndedPayload {
  return (
    typeof payload.callId === "string" &&
    (payload.status === "ended" || payload.status === "failed") &&
    (payload.endReason === null || typeof payload.endReason === "string") &&
    typeof payload.endedAt === "string" &&
    Number.isFinite(new Date(payload.endedAt).getTime())
  );
}

function isCallRingPayload(
  payload: Record<string, unknown>,
): payload is Record<string, unknown> & CallRingPayload {
  return (
    typeof payload.callId === "string" &&
    typeof payload.agenda === "string" &&
    payload.agenda.trim().length > 0 &&
    typeof payload.callerName === "string" &&
    (payload.mode === "audio" || payload.mode === "video") &&
    typeof payload.expiresInSeconds === "number" &&
    (payload.recordingMode === "off" ||
      payload.recordingMode === "screenshots" ||
      payload.recordingMode === "full")
  );
}

export function DeviceGatewayProvider({
  children,
  WebSocketImpl,
}: {
  children: ReactNode;
  WebSocketImpl?: WebSocketConstructor;
}) {
  const status = useDeviceSessionStore((state) => state.status);
  const ring = useDeviceSessionStore((state) => state.ring);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mintTokenRef = useRef<
    | ((
        credential: StoredDeviceCredential,
        generation: number,
        reconnect: boolean,
      ) => Promise<void>)
    | null
  >(null);
  const lifecycle = useRef(0);

  const clearRefresh = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = null;
  }, []);

  const handleEvent = useCallback((message: DeviceGatewayEventMessage) => {
    if (message.type === "call.ended" && isCallEndedPayload(message.payload)) {
      useDeviceSessionStore.getState().handleCallEnded(message.payload);
      return;
    }
    if (message.type !== "call.ring" || !isCallRingPayload(message.payload))
      return;
    const occurredAt = new Date(message.occurredAt).getTime();
    if (!Number.isFinite(occurredAt)) return;
    useDeviceSessionStore.getState().setRing({
      ...message.payload,
      expiresAt: new Date(
        occurredAt + message.payload.expiresInSeconds * 1_000,
      ).toISOString(),
    });
  }, []);

  const handleRevoked = useCallback(() => {
    clearRefresh();
    clearDeviceCredential();
    useDeviceSessionStore.getState().reset();
    useDeviceSessionStore.getState().setStatus("revoked");
  }, [clearRefresh]);

  const [client] = useState(
    // The ref-using callbacks are registered here but only invoked by socket
    // events after render; the analyzer cannot see across the client boundary.
    // oxlint-disable-next-line react/refs
    () =>
      new DeviceGatewayClient({
        WebSocketImpl,
        buildUrl: (token) => {
          const url = new URL(
            gatewayBaseUrl(
              import.meta.env.VITE_API_URL ?? "http://localhost:3000/api/v1",
            ),
          );
          url.searchParams.set("access_token", token);
          return url.toString();
        },
        getAccessToken: async () => {
          const token = useDeviceSessionStore.getState().accessToken;
          if (!token) throw new Error("Device access token is unavailable");
          return token;
        },
        handlers: {
          onStatusChange: (nextStatus) =>
            useDeviceSessionStore.getState().setStatus(nextStatus),
          onEvent: handleEvent,
          onRevoked: handleRevoked,
        },
      }),
  );

  const invalidateCredential = useCallback(() => {
    clearRefresh();
    client.stop();
    clearDeviceCredential();
    useDeviceSessionStore.getState().reset();
  }, [clearRefresh, client]);

  const mintToken = useCallback(
    async (
      credential: StoredDeviceCredential,
      generation: number,
      reconnect: boolean,
    ) => {
      try {
        const { data } = await deviceApi.post<DeviceAccessToken>(
          "/device-auth/token",
          {
            deviceId: credential.deviceId,
            credential: credential.credential,
          },
        );
        if (generation !== lifecycle.current) return;
        useDeviceSessionStore
          .getState()
          .setAccessToken(data.accessToken, data.expiresAt);

        clearRefresh();
        const ttlMs = Math.max(
          0,
          new Date(data.expiresAt).getTime() - Date.now(),
        );
        const refreshAfterMs = Math.max(30_000, ttlMs * 0.8);
        refreshTimer.current = setTimeout(() => {
          void mintTokenRef.current?.(credential, generation, true);
        }, refreshAfterMs);

        if (reconnect) {
          client.reconnectNow();
        } else {
          client.start();
        }
      } catch {
        if (generation === lifecycle.current) invalidateCredential();
      }
    },
    [clearRefresh, client, invalidateCredential],
  );
  useEffect(() => {
    mintTokenRef.current = mintToken;
  }, [mintToken]);

  const connect = useCallback(() => {
    const credential = readDeviceCredential();
    if (!credential) return;
    const generation = ++lifecycle.current;
    clearRefresh();
    useDeviceSessionStore.getState().setStatus("connecting");
    void mintToken(credential, generation, false);
  }, [clearRefresh, mintToken]);

  const disconnect = useCallback(() => {
    lifecycle.current += 1;
    clearRefresh();
    client.stop();
    clearDeviceCredential();
    useDeviceSessionStore.getState().reset();
  }, [clearRefresh, client]);

  useEffect(() => {
    if (readDeviceCredential()) connect();
    return () => {
      lifecycle.current += 1;
      clearRefresh();
      client.stop();
    };
  }, [clearRefresh, client, connect]);

  const respondToRing = useCallback(async (response: "accept" | "decline") => {
    const pendingRing = useDeviceSessionStore.getState().ring;
    if (!pendingRing) return;
    await deviceApi.post(
      `/device/calls/${pendingRing.callId}/invitations/respond`,
      { response },
    );
    if (response === "accept") {
      useDeviceSessionStore
        .getState()
        .setActiveCall(pendingRing.callId, pendingRing.mode);
    }
    useDeviceSessionStore.getState().setRing(null);
  }, []);

  const value = useMemo<DeviceGatewayContextValue>(
    () => ({ status, ring, respondToRing, connect, disconnect }),
    [connect, disconnect, respondToRing, ring, status],
  );

  return (
    <DeviceGatewayContext.Provider value={value}>
      {children}
    </DeviceGatewayContext.Provider>
  );
}
