import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api } from "../../api/client";
import type { SessionUser } from "../../api/types";
import { useSessionStore } from "../../stores/session-store";
import { MessagingContext } from "./messaging-context";
import type {
  ConversationMessage,
  ConversationSummary,
  CursorPage,
  MessageHistoryPage,
  MessagingClientFrame,
  MessagingConnectionStatus,
  MessagingServerEvent,
  OutboxMessage,
} from "./messaging-types";

const ACK_TIMEOUT_MS = 15_000;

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

function rejectionMessage(code: string) {
  switch (code) {
    case "rate_limited":
      return "Message rate limit reached. Retry shortly.";
    case "send_forbidden":
      return "You no longer have permission to send messages.";
    case "conversation_forbidden":
      return "This conversation is no longer available.";
    case "invalid_message":
      return "The message could not be accepted.";
    default:
      return "The message could not be delivered. Retry it.";
  }
}

export function MessagingProvider({ children }: { children: ReactNode }) {
  const user = useSessionStore((state) => state.user);
  return (
    <MessagingSessionProvider key={user?.id ?? "guest"} user={user}>
      {children}
    </MessagingSessionProvider>
  );
}

function MessagingSessionProvider({
  children,
  user,
}: {
  children: ReactNode;
  user: SessionUser | null;
}) {
  const enabled = Boolean(user?.permissions.includes("message.read"));
  const queryClient = useQueryClient();
  const socketRef = useRef<WebSocket | null>(null);
  const statusRef = useRef<MessagingConnectionStatus>("disabled");
  const outboxRef = useRef<OutboxMessage[]>([]);
  const activeConversationRef = useRef<string | null>(null);
  const acknowledgementTimers = useRef(new Map<string, number>());
  const seenMessageIds = useRef(new Set<string>());
  const [status, setStatusState] =
    useState<MessagingConnectionStatus>("disabled");
  const [outbox, setOutbox] = useState<OutboxMessage[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [typingByConversation, setTypingByConversation] = useState<
    Record<string, string[]>
  >({});

  useEffect(
    () => () => {
      // Messaging query keys are intentionally tenant-user local. Removing
      // them with the keyed provider prevents an offline thread snapshot from
      // leaking into, or remaining stale for, the next signed-in account.
      queryClient.removeQueries({ queryKey: ["messaging"] });
    },
    [queryClient],
  );

  const setStatus = useCallback((next: MessagingConnectionStatus) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);

  const updateOutbox = useCallback(
    (update: (current: OutboxMessage[]) => OutboxMessage[]) => {
      const next = update(outboxRef.current);
      outboxRef.current = next;
      setOutbox(next);
    },
    [],
  );

  const clearAcknowledgement = useCallback((clientMessageId: string) => {
    const timer = acknowledgementTimers.current.get(clientMessageId);
    if (timer) window.clearTimeout(timer);
    acknowledgementTimers.current.delete(clientMessageId);
  }, []);

  const sendFrame = useCallback(
    (socket: WebSocket, pending: OutboxMessage) => {
      if (socket.readyState !== WebSocket.OPEN) return;
      const frame: MessagingClientFrame = {
        type: "message.send",
        conversationId: pending.conversationId,
        clientMessageId: pending.clientMessageId,
        body: pending.body,
      };
      socket.send(JSON.stringify(frame));
      updateOutbox((current) =>
        current.map((entry) =>
          entry.clientMessageId === pending.clientMessageId
            ? {
                ...entry,
                status: "sending",
                error: undefined,
                retryable: undefined,
              }
            : entry,
        ),
      );
      clearAcknowledgement(pending.clientMessageId);
      const timer = window.setTimeout(() => {
        acknowledgementTimers.current.delete(pending.clientMessageId);
        updateOutbox((current) =>
          current.map((entry) =>
            entry.clientMessageId === pending.clientMessageId &&
            entry.status === "sending"
              ? {
                  ...entry,
                  status: "failed",
                  error:
                    "Delivery acknowledgement timed out. Retry the message.",
                  retryable: true,
                }
              : entry,
          ),
        );
      }, ACK_TIMEOUT_MS);
      acknowledgementTimers.current.set(pending.clientMessageId, timer);
    },
    [clearAcknowledgement, updateOutbox],
  );

  const flushOutbox = useCallback(
    (socket: WebSocket) => {
      for (const pending of [...outboxRef.current]
        .filter((entry) => entry.status === "queued")
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
        sendFrame(socket, pending);
      }
    },
    [sendFrame],
  );

  const mergeMessage = useCallback(
    (message: ConversationMessage) => {
      if (seenMessageIds.current.has(message.id)) return;
      seenMessageIds.current.add(message.id);
      if (seenMessageIds.current.size > 2_000) {
        const first = seenMessageIds.current.values().next().value;
        if (first) seenMessageIds.current.delete(first);
      }
      queryClient.setQueryData<InfiniteData<MessageHistoryPage>>(
        ["messaging", "history", message.conversationId],
        (current) => {
          if (!current?.pages.length) return current;
          const duplicate = current.pages.some((page) =>
            page.data.some(
              (entry) =>
                entry.id === message.id ||
                entry.clientMessageId === message.clientMessageId,
            ),
          );
          if (duplicate) return current;
          return {
            ...current,
            pages: current.pages.map((page, index) =>
              index === 0 ? { ...page, data: [message, ...page.data] } : page,
            ),
          };
        },
      );
      queryClient.setQueryData<InfiniteData<CursorPage<ConversationSummary>>>(
        ["messaging", "conversations"],
        (current) =>
          current
            ? {
                ...current,
                pages: current.pages.map((page) => ({
                  ...page,
                  data: page.data.map((conversation) =>
                    conversation.id === message.conversationId
                      ? {
                          ...conversation,
                          latestMessage: message,
                          lastMessageAt: message.createdAt,
                          unreadCount:
                            message.sender.id !== user?.id &&
                            activeConversationRef.current !==
                              message.conversationId
                              ? conversation.unreadCount + 1
                              : conversation.unreadCount,
                        }
                      : conversation,
                  ),
                })),
              }
            : current,
      );
      if (
        message.sender.id !== user?.id &&
        activeConversationRef.current !== message.conversationId
      ) {
        queryClient.setQueryData<{ count: number }>(
          ["messaging", "unread"],
          (current) => ({ count: (current?.count ?? 0) + 1 }),
        );
      }
    },
    [queryClient, user?.id],
  );

  const mergeReceipt = useCallback(
    (
      event: Extract<MessagingServerEvent, { type: "message.receipt.updated" }>,
    ) => {
      queryClient.setQueryData<InfiniteData<MessageHistoryPage>>(
        ["messaging", "history", event.conversationId],
        (current) =>
          current
            ? {
                ...current,
                pages: current.pages.map((page) => ({
                  ...page,
                  data: page.data.map((message) =>
                    message.createdAt <= event.readAt &&
                    message.sender.id !== event.userId &&
                    !message.readByUserIds.includes(event.userId)
                      ? {
                          ...message,
                          readByUserIds: [
                            ...message.readByUserIds,
                            event.userId,
                          ],
                        }
                      : message,
                  ),
                })),
              }
            : current,
      );
    },
    [queryClient],
  );

  useEffect(() => {
    if (!enabled || !user) return;
    const timers = acknowledgementTimers.current;
    let active = true;
    let currentSocket: WebSocket | null = null;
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
        currentSocket = socket;
        socketRef.current = socket;
        socket.onmessage = async (event) => {
          let message: MessagingServerEvent;
          try {
            message = JSON.parse(String(event.data)) as MessagingServerEvent;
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
            // Presence events are ephemeral. Reconcile on every authenticated
            // socket session—including the first one after login—so messages
            // committed while this user was offline are loaded from Postgres.
            await queryClient.invalidateQueries({
              queryKey: ["messaging"],
              refetchType: "active",
            });
            flushOutbox(socket);
            return;
          }
          if (message.type === "presence.changed") {
            setOnlineUserIds((current) => {
              const next = new Set(current);
              if (message.online) next.add(message.userId);
              else next.delete(message.userId);
              return next;
            });
            return;
          }
          if (
            message.type === "typing.started" ||
            message.type === "typing.stopped"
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
          if (message.type === "message.created") {
            clearAcknowledgement(message.message.clientMessageId);
            updateOutbox((current) =>
              current.filter(
                (entry) =>
                  entry.clientMessageId !== message.message.clientMessageId,
              ),
            );
            mergeMessage(message.message);
            return;
          }
          if (message.type === "message.rejected") {
            clearAcknowledgement(message.clientMessageId);
            updateOutbox((current) =>
              current.map((entry) =>
                entry.clientMessageId === message.clientMessageId
                  ? {
                      ...entry,
                      status: "failed",
                      error: rejectionMessage(message.code),
                      retryable: message.retryable,
                    }
                  : entry,
              ),
            );
            return;
          }
          if (message.type === "message.receipt.updated") {
            mergeReceipt(message);
            return;
          }
          if (message.type === "conversation.created" && message.conversation) {
            queryClient.setQueryData<
              InfiniteData<CursorPage<ConversationSummary>>
            >(["messaging", "conversations"], (current) => {
              if (!current?.pages.length) return current;
              if (
                current.pages.some((page) =>
                  page.data.some(
                    (conversation) =>
                      conversation.id === message.conversation!.id,
                  ),
                )
              ) {
                return current;
              }
              return {
                ...current,
                pages: current.pages.map((page, index) =>
                  index === 0
                    ? {
                        ...page,
                        data: [message.conversation!, ...page.data],
                      }
                    : page,
                ),
              };
            });
            return;
          }
          if (message.type === "conversation.updated") {
            void queryClient.invalidateQueries({
              queryKey: ["messaging", "conversations"],
            });
          } else if (message.type === "unread.changed") {
            if (typeof message.count === "number") {
              queryClient.setQueryData(["messaging", "unread"], {
                count: message.count,
              });
            } else {
              void queryClient.invalidateQueries({
                queryKey: ["messaging", "unread"],
              });
            }
          }
        };
        socket.onclose = () => {
          if (socketRef.current === socket) socketRef.current = null;
          window.clearInterval(heartbeatTimer);
          for (const timer of acknowledgementTimers.current.values()) {
            window.clearTimeout(timer);
          }
          acknowledgementTimers.current.clear();
          updateOutbox((current) =>
            current.map((entry) =>
              entry.status === "sending"
                ? { ...entry, status: "queued", error: undefined }
                : entry,
            ),
          );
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
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      currentSocket?.close(1000, "client_unmounted");
      socketRef.current = null;
    };
  }, [
    clearAcknowledgement,
    enabled,
    flushOutbox,
    mergeMessage,
    mergeReceipt,
    queryClient,
    setStatus,
    updateOutbox,
    user,
  ]);

  const sendTyping = useCallback((conversationId: string, typing: boolean) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) {
      const frame: MessagingClientFrame = {
        type: typing ? "typing.started" : "typing.stopped",
        conversationId,
      };
      socket.send(JSON.stringify(frame));
    }
  }, []);

  const sendMessage = useCallback(
    (conversationId: string, body: string) => {
      const pending: OutboxMessage = {
        clientMessageId: crypto.randomUUID(),
        conversationId,
        body: body.trim(),
        createdAt: new Date().toISOString(),
        status: "queued",
      };
      updateOutbox((current) => [...current, pending]);
      const socket = socketRef.current;
      if (
        statusRef.current === "connected" &&
        socket?.readyState === WebSocket.OPEN
      ) {
        sendFrame(socket, pending);
      }
      return pending.clientMessageId;
    },
    [sendFrame, updateOutbox],
  );

  const retryMessage = useCallback(
    (clientMessageId: string) => {
      const pending = outboxRef.current.find(
        (entry) => entry.clientMessageId === clientMessageId,
      );
      if (!pending) return;
      updateOutbox((current) =>
        current.map((entry) =>
          entry.clientMessageId === clientMessageId
            ? { ...entry, status: "queued", error: undefined }
            : entry,
        ),
      );
      const socket = socketRef.current;
      if (
        statusRef.current === "connected" &&
        socket?.readyState === WebSocket.OPEN
      ) {
        sendFrame(socket, { ...pending, status: "queued", error: undefined });
      }
    },
    [sendFrame, updateOutbox],
  );

  const typingUserIds = useCallback(
    (conversationId: string) => typingByConversation[conversationId] ?? [],
    [typingByConversation],
  );
  const outboxMessages = useCallback(
    (conversationId: string) =>
      outbox.filter((entry) => entry.conversationId === conversationId),
    [outbox],
  );
  const setActiveConversation = useCallback((conversationId: string | null) => {
    activeConversationRef.current = conversationId;
  }, []);

  const value = useMemo(
    () => ({
      status: enabled ? status : "disabled",
      onlineUserIds: enabled ? onlineUserIds : new Set<string>(),
      typingUserIds,
      sendTyping,
      sendMessage,
      retryMessage,
      outboxMessages,
      setActiveConversation,
    }),
    [
      enabled,
      onlineUserIds,
      outboxMessages,
      retryMessage,
      sendMessage,
      sendTyping,
      setActiveConversation,
      status,
      typingUserIds,
    ],
  );
  return (
    <MessagingContext.Provider value={value}>
      {children}
    </MessagingContext.Provider>
  );
}
