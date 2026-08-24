import { createContext, useContext } from "react";
import type { MessagingConnectionStatus } from "./messaging-types";

export interface MessagingContextValue {
  status: MessagingConnectionStatus;
  onlineUserIds: ReadonlySet<string>;
  typingUserIds: (conversationId: string) => string[];
  sendTyping: (conversationId: string, typing: boolean) => void;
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
