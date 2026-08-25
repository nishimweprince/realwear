export type MessagingConnectionStatus =
  "disabled" | "connecting" | "connected" | "reconnecting" | "offline";

export interface ConversationParticipant {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  lastReadAt: string | null;
}

export interface ConversationMessage {
  id: string;
  conversationId: string;
  clientMessageId: string;
  body: string;
  createdAt: string;
  sender: { id: string; firstName: string; lastName: string };
  readByUserIds: string[];
}

export interface ConversationSummary {
  id: string;
  type: "direct" | "group";
  title: string;
  createdAt: string;
  lastMessageAt: string | null;
  participants: ConversationParticipant[];
  latestMessage: ConversationMessage | null;
  unreadCount: number;
}

export interface CursorPage<T> {
  data: T[];
  nextCursor: string | null;
}

export interface MessageHistoryPage extends CursorPage<ConversationMessage> {
  lastReadAt: string | null;
}

export interface MessagingDirectory {
  people: Array<{
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    status: "active" | "invited";
    contactId: string | null;
    contactDisplayName: string | null;
    isCurrentUser: boolean;
  }>;
  groups: Array<{
    id: string;
    name: string;
    participantUserIds: string[];
  }>;
}
