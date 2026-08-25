export type MessagingConnectionStatus =
  "disabled" | "connecting" | "connected" | "reconnecting" | "offline";

export type OutboxStatus = "queued" | "sending" | "failed";

export interface OutboxMessage {
  clientMessageId: string;
  conversationId: string;
  body: string;
  createdAt: string;
  status: OutboxStatus;
  error?: string;
  retryable?: boolean;
}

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

export type MessagingServerEvent =
  | {
      type: "connection.ready";
      heartbeatIntervalSeconds: number;
      serverTime: string;
      onlineUserIds: string[];
    }
  | { type: "heartbeat.ack"; serverTime: string }
  | {
      type: "presence.changed";
      userId: string;
      online: boolean;
      occurredAt: string;
    }
  | {
      type: "typing.started" | "typing.stopped";
      conversationId: string;
      userId: string;
      occurredAt: string;
    }
  | {
      type: "message.created";
      conversationId: string;
      message: ConversationMessage;
      occurredAt: string;
    }
  | {
      type: "message.rejected";
      clientMessageId: string;
      code: string;
      retryable: boolean;
    }
  | {
      type: "message.receipt.updated";
      conversationId: string;
      userId: string;
      messageId: string;
      readAt: string;
      occurredAt: string;
    }
  | {
      type: "conversation.created" | "conversation.updated";
      conversation?: ConversationSummary;
      conversationId?: string;
      occurredAt: string;
    }
  | { type: "unread.changed"; count?: number; occurredAt: string }
  | { type: "gateway.error"; code: string };

export type MessagingClientFrame =
  | { type: "heartbeat" }
  | {
      type: "typing.started" | "typing.stopped";
      conversationId: string;
    }
  | {
      type: "message.send";
      conversationId: string;
      clientMessageId: string;
      body: string;
    };
