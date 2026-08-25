import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api/client";
import { useSessionStore } from "../../stores/session-store";
import { MessagingContext } from "./messaging-context";
import { MessagesPage } from "./messages-page";
import type { ConversationSummary } from "./messaging-types";

const conversation: ConversationSummary = {
  id: "00000000-0000-4000-8000-000000000001",
  type: "direct",
  title: "Jordan Lee",
  createdAt: "2026-08-24T12:00:00.000Z",
  lastMessageAt: null,
  latestMessage: null,
  unreadCount: 0,
  participants: [
    {
      id: "me",
      firstName: "Avery",
      lastName: "Morgan",
      email: "avery@example.test",
      lastReadAt: null,
    },
    {
      id: "peer",
      firstName: "Jordan",
      lastName: "Lee",
      email: "jordan@example.test",
      lastReadAt: null,
    },
  ],
};

describe("MessagesPage composer", () => {
  const sendMessage = vi.fn(() => "client-message-id");

  beforeEach(() => {
    useSessionStore.getState().setSession("access", {
      id: "me",
      organizationId: "organization",
      email: "avery@example.test",
      firstName: "Avery",
      lastName: "Morgan",
      organizationName: "Northstar",
      organizationSlug: "northstar",
      roles: ["Operator"],
      permissions: ["message.read", "message.send"],
    });
    vi.spyOn(api, "get").mockImplementation(async (url) => {
      if (String(url).includes("/messages")) {
        return {
          data: { data: [], nextCursor: null, lastReadAt: null },
        } as never;
      }
      return {
        data: { data: [conversation], nextCursor: null },
      } as never;
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    sendMessage.mockClear();
    act(() => useSessionStore.getState().clearSession());
  });

  it("uses a bounded long-form textarea and sends only with Ctrl or Command plus Enter", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MessagingContext.Provider
          value={{
            status: "connected",
            onlineUserIds: new Set(["peer"]),
            typingUserIds: () => [],
            sendTyping: vi.fn(),
            sendMessage,
            retryMessage: vi.fn(),
            outboxMessages: () => [],
            setActiveConversation: vi.fn(),
          }}
        >
          <MessagesPage />
        </MessagingContext.Provider>
      </QueryClientProvider>,
    );

    await user.click(await screen.findByRole("button", { name: /Jordan Lee/ }));
    const textarea = await screen.findByLabelText("Message Jordan Lee");
    expect(textarea).toHaveAttribute("rows", "3");
    expect(textarea).toHaveAttribute("maxlength", "4000");
    expect(screen.getByText("Ctrl/⌘ + Enter to send")).toBeInTheDocument();

    await user.type(textarea, "Line one{Enter}Line two");
    expect(textarea).toHaveValue("Line one\nLine two");
    expect(sendMessage).not.toHaveBeenCalled();

    Object.defineProperty(textarea, "scrollHeight", {
      configurable: true,
      value: 240,
    });
    fireEvent.change(textarea, {
      target: { value: "Line one\nLine two\nLine three" },
    });
    expect(textarea).toHaveStyle({ height: "192px", overflowY: "auto" });

    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(sendMessage).toHaveBeenCalledWith(
      conversation.id,
      "Line one\nLine two\nLine three",
    );
    expect(textarea).toHaveValue("");
    expect(screen.getByRole("button", { name: "Send message" })).toHaveClass(
      "size-11",
    );
  });
});
