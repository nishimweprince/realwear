import { createContext, useContext } from "react";
import type {
  MessagingConnectionStatus,
  OutboxMessage,
} from "./messaging-types";

export interface MessagingContextValue {
  status: MessagingConnectionStatus;
  onlineUserIds: ReadonlySet<string>;
  typingUserIds: (conversationId: string) => string[];
  sendTyping: (conversationId: string, typing: boolean) => void;
  sendMessage: (conversationId: string, body: string) => string;
  retryMessage: (clientMessageId: string) => void;
  outboxMessages: (conversationId: string) => OutboxMessage[];
  setActiveConversation: (conversationId: string | null) => void;
}

export const MessagingContext = createContext<MessagingContextValue | null>(
  null,
);

export function useMessaging() {
  const context = useContext(MessagingContext);
  if (!context)
    throw new Error("useMessaging must be used inside its provider");
  return context;
}
