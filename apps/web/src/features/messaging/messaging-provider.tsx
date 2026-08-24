import { useQueryClient } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api } from "../../api/client";
import { useSessionStore } from "../../stores/session-store";
import { MessagingContext } from "./messaging-context";
import type { MessagingConnectionStatus } from "./messaging-types";

interface GatewayMessage {
  type: string;
  conversationId?: string;
  userId?: string;
  online?: boolean;
  onlineUserIds?: string[];
  heartbeatIntervalSeconds?: number;
}

function gatewayUrl(ticket: string) {
  const base = new URL(
    import.meta.env.VITE_API_URL ?? "http://localhost:3000/api/v1",
    window.location.origin,
  );
  base.protocol = base.protocol === "https:" ? "wss:" : "ws:";
  base.pathname = "/messaging-gateway";
  base.search = new URLSearchParams({ ticket }).toString();
  return base.toString();
}

export function MessagingProvider({ children }: { children: ReactNode }) {
  const user = useSessionStore((state) => state.user);
  const enabled = Boolean(user?.permissions.includes("message.read"));
  const queryClient = useQueryClient();
  const socketRef = useRef<WebSocket | null>(null);
  const [status, setStatus] = useState<MessagingConnectionStatus>("disabled");
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [typingByConversation, setTypingByConversation] = useState<
    Record<string, string[]>
  >({});

  useEffect(() => {
    if (!enabled || !user) {
      return;
    }
    let active = true;
    let reconnectTimer: number | undefined;
    let heartbeatTimer: number | undefined;
    let attempt = 0;

    const connect = async () => {
      setStatus(attempt ? "reconnecting" : "connecting");
      try {
        const { data } = await api.post<{ ticket: string }>(
          "/messaging/gateway-ticket",
        );
        if (!active) return;
        const socket = new WebSocket(gatewayUrl(data.ticket));
        socketRef.current = socket;
        socket.onmessage = (event) => {
          let message: GatewayMessage;
          try {
            message = JSON.parse(String(event.data)) as GatewayMessage;
          } catch {
            return;
          }
          if (message.type === "connection.ready") {
            attempt = 0;
            setStatus("connected");
            setOnlineUserIds(new Set(message.onlineUserIds ?? []));
            window.clearInterval(heartbeatTimer);
            heartbeatTimer = window.setInterval(
              () => {
                if (socket.readyState === WebSocket.OPEN) {
                  socket.send(JSON.stringify({ type: "heartbeat" }));
                }
              },
              Math.max(5, message.heartbeatIntervalSeconds ?? 25) * 1000,
            );
            return;
          }
          if (message.type === "presence.changed" && message.userId) {
            setOnlineUserIds((current) => {
              const next = new Set(current);
              if (message.online) next.add(message.userId!);
              else next.delete(message.userId!);
              return next;
            });
            return;
          }
          if (
            ["typing.started", "typing.stopped"].includes(message.type) &&
            message.conversationId &&
            message.userId
          ) {
            const { conversationId, userId } = message;
            setTypingByConversation((current) => {
              const users = new Set(current[conversationId] ?? []);
              if (message.type === "typing.started") users.add(userId);
              else users.delete(userId);
              return { ...current, [conversationId]: [...users] };
            });
            if (message.type === "typing.started") {
              window.setTimeout(() => {
                setTypingByConversation((current) => ({
                  ...current,
                  [conversationId]: (current[conversationId] ?? []).filter(
                    (id) => id !== userId,
                  ),
                }));
              }, 4500);
            }
            return;
          }
          if (
            [
              "message.created",
              "message.receipt.updated",
              "conversation.created",
              "conversation.updated",
              "unread.changed",
            ].includes(message.type)
          ) {
            void queryClient.invalidateQueries({ queryKey: ["messaging"] });
          }
        };
        socket.onclose = () => {
          if (socketRef.current === socket) socketRef.current = null;
          window.clearInterval(heartbeatTimer);
          if (!active) return;
          setStatus(navigator.onLine ? "reconnecting" : "offline");
          const delay = Math.min(15_000, 500 * 2 ** Math.min(attempt++, 5));
          reconnectTimer = window.setTimeout(() => void connect(), delay);
        };
        socket.onerror = () => socket.close();
      } catch {
        if (!active) return;
        setStatus(navigator.onLine ? "reconnecting" : "offline");
        const delay = Math.min(15_000, 500 * 2 ** Math.min(attempt++, 5));
        reconnectTimer = window.setTimeout(() => void connect(), delay);
      }
    };

    const handleOnline = () => {
      if (!socketRef.current) {
        window.clearTimeout(reconnectTimer);
        void connect();
      }
    };
    const handleOffline = () => setStatus("offline");
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    void connect();
    return () => {
      active = false;
      window.clearTimeout(reconnectTimer);
      window.clearInterval(heartbeatTimer);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      socketRef.current?.close(1000, "client_unmounted");
      socketRef.current = null;
    };
  }, [enabled, queryClient, user]);

  const sendTyping = useCallback((conversationId: string, typing: boolean) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(
        JSON.stringify({
          type: typing ? "typing.started" : "typing.stopped",
          conversationId,
        }),
      );
    }
  }, []);

  const typingUserIds = useCallback(
    (conversationId: string) => typingByConversation[conversationId] ?? [],
    [typingByConversation],
  );

  const value = useMemo(
    () => ({
      status: enabled ? status : "disabled",
      onlineUserIds: enabled ? onlineUserIds : new Set<string>(),
      typingUserIds,
      sendTyping,
    }),
    [enabled, onlineUserIds, sendTyping, status, typingUserIds],
  );
  return (
    <MessagingContext.Provider value={value}>
      {children}
    </MessagingContext.Provider>
  );
}
