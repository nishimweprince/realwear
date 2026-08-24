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
  emit(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) } as MessageEvent);
  }
}

function Consumer() {
  const messaging = useMessaging();
  return (
    <div>
      <span>{messaging.status}</span>
      <span>
        {messaging.onlineUserIds.has("peer") ? "peer online" : "peer offline"}
      </span>
      <button onClick={() => messaging.sendTyping("conversation", true)}>
        Type
      </button>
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
    expect(socket.url).toContain("ticket=single-use-ticket");
    act(() =>
      socket.emit({
        type: "connection.ready",
        heartbeatIntervalSeconds: 25,
        onlineUserIds: ["peer"],
      }),
    );
    expect(screen.getByText("connected")).toBeInTheDocument();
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
});
