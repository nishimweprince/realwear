import type { ReceivedChatMessage } from "@livekit/components-react";
import { ConnectionState } from "livekit-client";
import { createContext, useContext } from "react";
import type { Call, MediaConnection } from "../../api/types";
import type { DeviceSelection } from "./device-preflight";

export interface ActiveConsultationSession {
  call: Call;
  connection: MediaConnection;
  devices: DeviceSelection;
}

export interface ActiveConsultationContextValue {
  session: ActiveConsultationSession | null;
  connectionState: ConnectionState;
  isMicrophoneEnabled: boolean;
  isCameraEnabled: boolean;
  isScreenShareEnabled: boolean;
  screenShareSupported: boolean;
  messages: ReceivedChatMessage[];
  unreadMessages: number;
  draft: string;
  chatError: string | null;
  mediaError: string | null;
  isSendingMessage: boolean;
  ending: boolean;
  actionError: string | null;
  canEndForEveryone: boolean;
  startSession: (session: ActiveConsultationSession) => void;
  clearSession: () => void;
  retrySession: () => void;
  leaveSession: () => Promise<void>;
  endSession: () => Promise<void>;
  toggleMicrophone: () => Promise<void>;
  toggleCamera: () => Promise<void>;
  toggleScreenShare: () => Promise<void>;
  setDraft: (draft: string) => void;
  sendDraft: () => Promise<void>;
  markChatRead: () => void;
}

export const ActiveConsultationContext =
  createContext<ActiveConsultationContextValue | null>(null);

export function useActiveConsultation() {
  const context = useContext(ActiveConsultationContext);
  if (!context) {
    throw new Error(
      "useActiveConsultation must be used within ActiveConsultationProvider",
    );
  }
  return context;
}
