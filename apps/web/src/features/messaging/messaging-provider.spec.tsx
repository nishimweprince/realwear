import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api/client";
import { useSessionStore } from "../../stores/session-store";
import { useMessaging } from "./messaging-context";
import { MessagingProvider } from "./messaging-provider";

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  static OPEN = 1;
  readyState = FakeWebSocket.OPEN;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  sent: string[] = [];
  readonly url: string;
  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }
  send(value: string) {
    this.sent.push(value);
  }
  close() {
    this.readyState = 3;
  }
  disconnect() {
    this.readyState = 3;
    this.onclose?.();
  }
  emit(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) } as MessageEvent);
  }
}

function Consumer() {
  const messaging = useMessaging();
  const outbox = messaging.outboxMessages("conversation");
  return (
    <div>
      <span>{messaging.status}</span>
      <span>
        {messaging.onlineUserIds.has("peer") ? "peer online" : "peer offline"}
      </span>
      <button onClick={() => messaging.sendTyping("conversation", true)}>
        Type
      </button>
      <button
        onClick={() =>
          messaging.sendMessage("conversation", "Detailed field update")
        }
      >
        Send
      </button>
      {outbox.map((message) => (
        <span key={message.clientMessageId}>
          {message.status}:{message.error ?? message.body}
          {message.status === "failed" && message.retryable !== false && (
            <button
              onClick={() => messaging.retryMessage(message.clientMessageId)}
            >
              Retry delivery
            </button>
          )}
        </span>
      ))}
    </div>
  );
}

describe("MessagingProvider", () => {
  beforeEach(() => {
    FakeWebSocket.instances = [];
    vi.stubGlobal("WebSocket", FakeWebSocket);
    vi.spyOn(api, "post").mockResolvedValue({
      data: { ticket: "single-use-ticket" },
    });
    useSessionStore.getState().setSession("access", {
      id: "me",
      organizationId: "organization",
      email: "me@example.test",
      firstName: "Field",
      lastName: "Operator",
      organizationName: "Northstar",
      organizationSlug: "northstar",
      roles: ["Operator"],
      permissions: ["message.read", "message.send"],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    act(() => useSessionStore.getState().clearSession());
  });

  it("connects with a one-use ticket and exposes presence and typing", async () => {
    const queryClient = new QueryClient();
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    render(
      <QueryClientProvider client={queryClient}>
        <MessagingProvider>
          <Consumer />
        </MessagingProvider>
      </QueryClientProvider>,
    );
    await act(async () => {
      await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
    });
    const socket = FakeWebSocket.instances[0];
    expect(socket.url).toContain("ticket=single-use-ticket");
    act(() =>
      socket.emit({
        type: "connection.ready",
        heartbeatIntervalSeconds: 25,
        onlineUserIds: ["peer"],
      }),
    );
    expect(screen.getByText("connected")).toBeInTheDocument();
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["messaging"],
      refetchType: "active",
    });
    expect(screen.getByText("peer online")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Type" }));
    expect(socket.sent).toContain(
      JSON.stringify({
        type: "typing.started",
        conversationId: "conversation",
      }),
    );
    act(() =>
      socket.emit({ type: "presence.changed", userId: "peer", online: false }),
    );
    expect(screen.getByText("peer offline")).toBeInTheDocument();
  });

  it("queues before readiness, sends over the socket, and clears on canonical acknowledgement", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MessagingProvider>
          <Consumer />
        </MessagingProvider>
      </QueryClientProvider>,
    );
    await act(async () => {
      await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
    });
    const socket = FakeWebSocket.instances[0];
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(screen.getByText(/^queued:/)).toBeInTheDocument();
    expect(socket.sent).not.toEqual(
      expect.arrayContaining([
        expect.stringContaining('"type":"message.send"'),
      ]),
    );

    await act(async () => {
      socket.emit({
        type: "connection.ready",
        heartbeatIntervalSeconds: 25,
        onlineUserIds: [],
      });
      await vi.waitFor(() =>
        expect(socket.sent).toEqual(
          expect.arrayContaining([
            expect.stringContaining('"type":"message.send"'),
          ]),
        ),
      );
    });
    const frame = JSON.parse(
      socket.sent.find((value) => value.includes('"message.send"'))!,
    ) as { clientMessageId: string };
    expect(screen.getByText(/^sending:/)).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledTimes(1);

    act(() =>
      socket.emit({
        type: "message.created",
        conversationId: "conversation",
        occurredAt: new Date().toISOString(),
        message: {
          id: "message-1",
          conversationId: "conversation",
          clientMessageId: frame.clientMessageId,
          body: "Detailed field update",
          createdAt: new Date().toISOString(),
          sender: { id: "me", firstName: "Field", lastName: "Operator" },
          readByUserIds: [],
        },
      }),
    );
    expect(screen.queryByText(/Detailed field update/)).not.toBeInTheDocument();
  });

  it("returns unacknowledged messages to the session queue after disconnect", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MessagingProvider>
          <Consumer />
        </MessagingProvider>
      </QueryClientProvider>,
    );
    await act(async () => {
      await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
    });
    const socket = FakeWebSocket.instances[0];
    act(() =>
      socket.emit({
        type: "connection.ready",
        heartbeatIntervalSeconds: 25,
        onlineUserIds: [],
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(screen.getByText(/^sending:/)).toBeInTheDocument();
    act(() => socket.disconnect());
    expect(screen.getByText(/^queued:/)).toBeInTheDocument();
    expect(screen.getByText("reconnecting")).toBeInTheDocument();
  });

  it("correlates a retryable server rejection and resends the same client id", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MessagingProvider>
          <Consumer />
        </MessagingProvider>
      </QueryClientProvider>,
    );
    await act(async () => {
      await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
    });
    const socket = FakeWebSocket.instances[0];
    act(() =>
      socket.emit({
        type: "connection.ready",
        heartbeatIntervalSeconds: 25,
        onlineUserIds: [],
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    const firstFrame = JSON.parse(
      socket.sent.find((value) => value.includes('"message.send"'))!,
    ) as { clientMessageId: string };
    act(() =>
      socket.emit({
        type: "message.rejected",
        clientMessageId: firstFrame.clientMessageId,
        code: "temporarily_unavailable",
        retryable: true,
      }),
    );
    expect(screen.getByText(/^failed:/)).toHaveTextContent(
      "The message could not be delivered",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Retry delivery" }),
    );
    const messageFrames = socket.sent
      .filter((value) => value.includes('"message.send"'))
      .map((value) => JSON.parse(value) as { clientMessageId: string });
    expect(messageFrames).toHaveLength(2);
    expect(messageFrames[1].clientMessageId).toBe(firstFrame.clientMessageId);
  });
});
