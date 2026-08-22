import {
  LiveKitRoom,
  RoomAudioRenderer,
  useChat,
  useConnectionState,
  useLocalParticipant,
} from "@livekit/components-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ConnectionState,
  DisconnectReason,
  type LocalParticipant,
} from "livekit-client";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { api, apiErrorMessage } from "../../api/client";
import type { Call } from "../../api/types";
import { useAuth } from "../auth/auth-context";
import {
  ActiveConsultationContext,
  type ActiveConsultationContextValue,
  type ActiveConsultationSession,
} from "./active-consultation-context";

const MAX_CHAT_LENGTH = 2_000;

export function ActiveConsultationProvider({
  children,
}: {
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [session, setSession] = useState<ActiveConsultationSession | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [ending, setEnding] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const callQuery = useQuery({
    queryKey: ["call", session?.call.id],
    queryFn: async () =>
      (await api.get<Call>(`/calls/${session?.call.id}`)).data,
    enabled: Boolean(session),
    refetchInterval: (query) =>
      ["ringing", "active"].includes(query.state.data?.status ?? "")
        ? 5_000
        : false,
  });
  const currentSession = useMemo(() => {
    if (
      session &&
      callQuery.data &&
      ["ended", "failed"].includes(callQuery.data.status)
    ) {
      return null;
    }
    return session && callQuery.data
      ? { ...session, call: callQuery.data }
      : session;
  }, [callQuery.data, session]);

  const clearSession = useCallback(() => {
    setSession(null);
    setAttempt(0);
    setEnding(false);
    setActionError(null);
  }, []);

  const startSession = useCallback((next: ActiveConsultationSession) => {
    setSession(next);
    setAttempt(0);
    setEnding(false);
    setActionError(null);
  }, []);

  const finishSession = useCallback(
    async (kind: "leave" | "end") => {
      if (!session || ending) return;
      setEnding(true);
      setActionError(null);
      try {
        const path =
          kind === "end"
            ? `/calls/${session.call.id}/end`
            : `/calls/${session.call.id}/leave`;
        const endedCall = (
          await api.post<Call>(path, kind === "leave" ? {} : undefined)
        ).data;
        queryClient.setQueryData(["call", session.call.id], endedCall);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["calls"] }),
          queryClient.invalidateQueries({
            queryKey: ["call-participants", session.call.id],
          }),
          queryClient.invalidateQueries({ queryKey: ["call-invitations"] }),
          queryClient.invalidateQueries({ queryKey: ["consultation-queue"] }),
        ]);
        clearSession();
      } catch (error) {
        setActionError(apiErrorMessage(error));
        setEnding(false);
        throw error;
      }
    },
    [clearSession, ending, queryClient, session],
  );

  const canEndForEveryone = Boolean(user?.permissions.includes("call.end"));
  const baseValue = useMemo<ActiveConsultationContextValue>(
    () => ({
      session: currentSession,
      connectionState: currentSession
        ? currentSession.connection.provider === "fake"
          ? ConnectionState.Connected
          : ConnectionState.Connecting
        : ConnectionState.Disconnected,
      isMicrophoneEnabled:
        currentSession?.connection.provider === "fake",
      isCameraEnabled: false,
      isScreenShareEnabled: false,
      screenShareSupported: false,
      messages: [],
      unreadMessages: 0,
      draft: "",
      chatError: null,
      mediaError: null,
      isSendingMessage: false,
      ending,
      actionError,
      canEndForEveryone,
      startSession,
      clearSession,
      retrySession: () => setAttempt((value) => value + 1),
      leaveSession: () => finishSession("leave"),
      endSession: () => finishSession("end"),
      toggleMicrophone: async () => undefined,
      toggleCamera: async () => undefined,
      toggleScreenShare: async () => undefined,
      setDraft: () => undefined,
      sendDraft: async () => undefined,
      markChatRead: () => undefined,
    }),
    [
      actionError,
      canEndForEveryone,
      clearSession,
      currentSession,
      ending,
      finishSession,
      startSession,
    ],
  );

  if (!currentSession || currentSession.connection.provider === "fake") {
    return (
      <ActiveConsultationContext.Provider value={baseValue}>
        {children}
      </ActiveConsultationContext.Provider>
    );
  }

  const { connection, call, devices } = currentSession;
  return (
    <LiveKitRoom
      key={`${connection.token}:${attempt}`}
      token={connection.token}
      serverUrl={connection.url}
      connect
      audio={devices.microphoneId ? { deviceId: devices.microphoneId } : true}
      video={
        call.mode === "video"
          ? devices.cameraId
            ? { deviceId: devices.cameraId }
            : true
          : false
      }
      options={{ adaptiveStream: true, dynacast: true }}
      onDisconnected={(reason) => {
        if (
          reason === DisconnectReason.ROOM_DELETED ||
          reason === DisconnectReason.ROOM_CLOSED
        ) {
          void api
            .get<Call>(`/calls/${call.id}`)
            .then(({ data }) =>
              queryClient.setQueryData(["call", call.id], data),
            )
            .finally(clearSession);
        }
      }}
      className="contents"
    >
      <ConnectedConsultationRuntime baseValue={baseValue}>
        {children}
      </ConnectedConsultationRuntime>
      <RoomAudioRenderer />
    </LiveKitRoom>
  );
}

function ConnectedConsultationRuntime({
  baseValue,
  children,
}: {
  baseValue: ActiveConsultationContextValue;
  children: ReactNode;
}) {
  const connectionState = useConnectionState();
  const {
    localParticipant,
    isMicrophoneEnabled,
    isCameraEnabled,
    isScreenShareEnabled,
  } = useLocalParticipant();
  const { chatMessages, send, isSending } = useChat();
  const [draft, setDraft] = useState("");
  const [chatError, setChatError] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [lastReadAt, setLastReadAt] = useState(0);
  const localIdentity = localParticipant.identity;
  const unreadMessages = chatMessages.filter(
    (message) =>
      message.timestamp > lastReadAt &&
      message.from?.identity !== localIdentity,
  ).length;
  const screenShareSupported = Boolean(
    navigator.mediaDevices?.getDisplayMedia,
  );

  const runMediaAction = useCallback(
    async (action: (participant: LocalParticipant) => Promise<unknown>) => {
      setMediaError(null);
      try {
        await action(localParticipant);
      } catch (error) {
        const name = error instanceof Error ? error.name : "";
        setMediaError(
          name === "NotAllowedError"
            ? "Screen sharing was not started. Choose a screen or allow access to continue."
            : error instanceof Error
              ? error.message
              : "The media control could not be changed.",
        );
      }
    },
    [localParticipant],
  );

  const value = useMemo<ActiveConsultationContextValue>(
    () => ({
      ...baseValue,
      connectionState,
      isMicrophoneEnabled,
      isCameraEnabled,
      isScreenShareEnabled,
      screenShareSupported,
      messages: chatMessages,
      unreadMessages,
      draft,
      chatError,
      mediaError,
      isSendingMessage: isSending,
      toggleMicrophone: async () =>
        runMediaAction((participant) =>
          participant.setMicrophoneEnabled(!isMicrophoneEnabled),
        ),
      toggleCamera: async () =>
        runMediaAction((participant) =>
          participant.setCameraEnabled(!isCameraEnabled),
        ),
      toggleScreenShare: async () => {
        if (!screenShareSupported) {
          setMediaError("Screen sharing is not supported by this browser.");
          return;
        }
        await runMediaAction((participant) =>
          participant.setScreenShareEnabled(!isScreenShareEnabled),
        );
      },
      setDraft: (nextDraft) => {
        setChatError(null);
        setDraft(nextDraft.slice(0, MAX_CHAT_LENGTH));
      },
      sendDraft: async () => {
        const message = draft.trim();
        if (!message || isSending) return;
        if (connectionState !== ConnectionState.Connected) {
          setChatError("Messages can be sent after the call reconnects.");
          return;
        }
        setChatError(null);
        try {
          await send(message);
          setDraft("");
        } catch (error) {
          setChatError(
            error instanceof Error
              ? error.message
              : "The message could not be sent.",
          );
        }
      },
      markChatRead: () => {
        const latest = chatMessages.at(-1)?.timestamp ?? Date.now();
        setLastReadAt(latest);
      },
    }),
    [
      baseValue,
      chatError,
      chatMessages,
      connectionState,
      draft,
      isCameraEnabled,
      isMicrophoneEnabled,
      isScreenShareEnabled,
      isSending,
      mediaError,
      runMediaAction,
      screenShareSupported,
      send,
      unreadMessages,
    ],
  );

  return (
    <ActiveConsultationContext.Provider value={value}>
      {children}
    </ActiveConsultationContext.Provider>
  );
}
