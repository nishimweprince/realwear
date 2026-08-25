import axios from "axios";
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
import { fullJitterDelay } from "../../lib/full-jitter";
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

const MAX_TOKEN_SKEW_MS = 120_000;
const MIN_RETRY_DELAY_MS = 1_000;
const MAX_RETRY_DELAY_MS = 30_000;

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
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lifecycle = useRef(0);
  const tokenSkewMs = useRef(MAX_TOKEN_SKEW_MS);
  const exchangeInFlight = useRef<{
    generation: number;
    promise: Promise<string>;
  } | null>(null);
  const ensureAccessTokenRef = useRef<(() => Promise<string>) | null>(null);
  const refreshWithRetryRef = useRef<
    | ((
        credential: StoredDeviceCredential,
        generation: number,
        attempt: number,
      ) => Promise<void>)
    | null
  >(null);

  const clearTimers = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    if (retryTimer.current) clearTimeout(retryTimer.current);
    refreshTimer.current = null;
    retryTimer.current = null;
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
    clearTimers();
    clearDeviceCredential();
    useDeviceSessionStore.getState().reset();
    useDeviceSessionStore.getState().setStatus("revoked");
  }, [clearTimers]);

  const [client] = useState(
    // The constructor stores ref-backed callbacks but does not invoke them during
    // render; socket activity begins only from effects or explicit user actions.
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
        getAccessToken: () => {
          const ensure = ensureAccessTokenRef.current;
          if (!ensure)
            return Promise.reject(
              new Error("Device access token lifecycle is unavailable"),
            );
          return ensure();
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
    clearTimers();
    client.stop();
    clearDeviceCredential();
    useDeviceSessionStore.getState().reset();
  }, [clearTimers, client]);

  const scheduleRefresh = useCallback(
    (
      credential: StoredDeviceCredential,
      generation: number,
      expiresAt: string,
    ) => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      const ttlMs = Math.max(0, new Date(expiresAt).getTime() - Date.now());
      const refreshAfterMs = Math.max(1_000, ttlMs * 0.8);
      refreshTimer.current = setTimeout(() => {
        refreshTimer.current = null;
        void refreshWithRetryRef.current?.(credential, generation, 0);
      }, refreshAfterMs);
    },
    [],
  );

  const exchangeToken = useCallback(
    (credential: StoredDeviceCredential, generation: number) => {
      const current = exchangeInFlight.current;
      if (current?.generation === generation) return current.promise;

      const promise = (async () => {
        try {
          const { data } = await deviceApi.post<DeviceAccessToken>(
            "/device-auth/token",
            {
              deviceId: credential.deviceId,
              credential: credential.credential,
            },
          );
          if (generation !== lifecycle.current)
            throw new Error("Device token lifecycle was superseded");
          const ttlMs = Math.max(
            0,
            new Date(data.expiresAt).getTime() - Date.now(),
          );
          tokenSkewMs.current = Math.min(
            MAX_TOKEN_SKEW_MS,
            Math.max(1_000, ttlMs * 0.2),
          );
          useDeviceSessionStore
            .getState()
            .setAccessToken(data.accessToken, data.expiresAt);
          scheduleRefresh(credential, generation, data.expiresAt);
          return data.accessToken;
        } catch (error) {
          if (
            generation === lifecycle.current &&
            axios.isAxiosError(error) &&
            (error.response?.status === 401 || error.response?.status === 403)
          ) {
            invalidateCredential();
          }
          throw error;
        } finally {
          if (exchangeInFlight.current?.generation === generation) {
            exchangeInFlight.current = null;
          }
        }
      })();
      exchangeInFlight.current = { generation, promise };
      return promise;
    },
    [invalidateCredential, scheduleRefresh],
  );

  const ensureAccessToken = useCallback(async () => {
    const state = useDeviceSessionStore.getState();
    const expiresAt = state.accessTokenExpiresAt
      ? new Date(state.accessTokenExpiresAt).getTime()
      : 0;
    if (
      state.accessToken &&
      Number.isFinite(expiresAt) &&
      expiresAt - Date.now() > tokenSkewMs.current
    ) {
      return state.accessToken;
    }
    const credential = readDeviceCredential();
    if (!credential) throw new Error("Device credential is unavailable");
    return exchangeToken(credential, lifecycle.current);
  }, [exchangeToken]);
  useEffect(() => {
    ensureAccessTokenRef.current = ensureAccessToken;
  }, [ensureAccessToken]);

  const refreshWithRetry = useCallback(
    async (
      credential: StoredDeviceCredential,
      generation: number,
      attempt: number,
    ) => {
      try {
        await exchangeToken(credential, generation);
        if (generation !== lifecycle.current) return;
        if (retryTimer.current) clearTimeout(retryTimer.current);
        retryTimer.current = null;
        client.reconnectNow();
      } catch {
        if (generation !== lifecycle.current || !readDeviceCredential()) return;
        useDeviceSessionStore.getState().setStatus("reconnecting");
        if (retryTimer.current) clearTimeout(retryTimer.current);
        retryTimer.current = setTimeout(
          () => {
            retryTimer.current = null;
            void refreshWithRetryRef.current?.(
              credential,
              generation,
              attempt + 1,
            );
          },
          fullJitterDelay(attempt, MIN_RETRY_DELAY_MS, MAX_RETRY_DELAY_MS),
        );
      }
    },
    [client, exchangeToken],
  );
  useEffect(() => {
    refreshWithRetryRef.current = refreshWithRetry;
  }, [refreshWithRetry]);

  const connect = useCallback(() => {
    if (!readDeviceCredential()) return;
    lifecycle.current += 1;
    clearTimers();
    useDeviceSessionStore.getState().setStatus("connecting");
    client.start();
  }, [clearTimers, client]);

  const disconnect = useCallback(() => {
    lifecycle.current += 1;
    clearTimers();
    client.stop();
    clearDeviceCredential();
    useDeviceSessionStore.getState().reset();
  }, [clearTimers, client]);

  useEffect(() => {
    if (readDeviceCredential()) connect();
    return () => {
      lifecycle.current += 1;
      clearTimers();
      client.stop();
    };
  }, [clearTimers, client, connect]);

  const respondToRing = useCallback(
    async (response: "accept" | "decline") => {
      const pendingRing = useDeviceSessionStore.getState().ring;
      if (!pendingRing) return;
      await ensureAccessToken();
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
    },
    [ensureAccessToken],
  );

  const value = useMemo<DeviceGatewayContextValue>(
    () => ({
      status,
      ring,
      respondToRing,
      ensureAccessToken,
      connect,
      disconnect,
    }),
    [connect, disconnect, ensureAccessToken, respondToRing, ring, status],
  );

  return (
    <DeviceGatewayContext.Provider value={value}>
      {children}
    </DeviceGatewayContext.Provider>
  );
}
