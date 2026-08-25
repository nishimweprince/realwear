import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDeviceSessionStore } from "../../stores/device-session-store";
import { writeDeviceCredential } from "../device-setup/device-credential-store";
import { useDeviceGateway } from "./device-gateway-context";
import { DeviceGatewayProvider } from "./device-gateway-provider";

const { post } = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("../../api/client", () => ({ deviceApi: { post } }));

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  readonly url: string;
  readyState = 0;
  sent: string[] = [];
  private listeners = new Map<string, Set<(event: never) => void>>();

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  addEventListener(type: string, listener: (event: never) => void) {
    const listeners = this.listeners.get(type) ?? new Set();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  send(data: string) {
    this.sent.push(data);
  }

  open() {
    this.readyState = 1;
    this.emit("open", {});
  }

  receive(message: Record<string, unknown>) {
    this.emit("message", { data: JSON.stringify(message) });
  }

  close(code = 1000) {
    this.readyState = 3;
    this.emit("close", { code });
  }

  private emit(type: string, event: unknown) {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event as never);
    }
  }
}

const WebSocketImpl = FakeWebSocket as unknown as new (
  url: string,
) => WebSocket;

function Probe() {
  const gateway = useDeviceGateway();
  return (
    <div>
      <span data-testid="status">{gateway.status}</span>
      <span data-testid="ring">{gateway.ring?.callId ?? "none"}</span>
      <span data-testid="end-notice">
        {useDeviceSessionStore((state) => state.callEndNotice)?.endReason ??
          "none"}
      </span>
      <button onClick={() => void gateway.respondToRing("accept")}>
        Accept
      </button>
      <button onClick={gateway.connect}>Connect</button>
      <button onClick={gateway.disconnect}>Disconnect</button>
    </div>
  );
}

function renderProvider() {
  return render(
    <DeviceGatewayProvider WebSocketImpl={WebSocketImpl}>
      <Probe />
    </DeviceGatewayProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2026-08-21T12:00:00.000Z"));
  window.localStorage.clear();
  useDeviceSessionStore.getState().reset();
  FakeWebSocket.instances = [];
  post.mockReset();
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  post.mockImplementation((url: string) => {
    if (url === "/device-auth/token") {
      const mintCount = post.mock.calls.filter(
        ([calledUrl]) => calledUrl === "/device-auth/token",
      ).length;
      return Promise.resolve({
        data: {
          accessToken: `device-token-${mintCount}`,
          expiresAt: new Date(Date.now() + 900_000).toISOString(),
        },
      });
    }
    return Promise.resolve({ data: {} });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  act(() => useDeviceSessionStore.getState().reset());
});

describe("DeviceGatewayProvider", () => {
  it("stays idle without a stored device credential", () => {
    renderProvider();
    expect(screen.getByTestId("status")).toHaveTextContent("idle");
    expect(post).not.toHaveBeenCalled();
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it("connects a stored device, receives a ring, and accepts it", async () => {
    writeDeviceCredential({
      deviceId: "33333333-3333-4333-8333-333333333333",
      credential: "credential",
      internalId: "NORTHS-0042",
      label: "Bay 3",
    });
    renderProvider();
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
    const socket = FakeWebSocket.instances[0];
    act(() => {
      socket.open();
      socket.receive({
        type: "gateway.ready",
        heartbeatIntervalSeconds: 30,
        serverTime: new Date().toISOString(),
      });
    });
    expect(screen.getByTestId("status")).toHaveTextContent("online");

    act(() => {
      socket.receive({
        type: "call.ring",
        deviceId: "33333333-3333-4333-8333-333333333333",
        organizationId: "organization-1",
        occurredAt: "2026-08-21T12:00:00.000Z",
        payload: {
          callId: "call-42",
          callerUserId: "user-1",
          callerDeviceId: null,
          callerName: "Field Operator",
          agenda: "Inspect hydraulic pressure",
          mode: "video",
          recordingMode: "off",
          expiresInSeconds: 60,
        },
      });
    });
    expect(screen.getByTestId("ring")).toHaveTextContent("call-42");
    expect(useDeviceSessionStore.getState().ring?.expiresAt).toBe(
      "2026-08-21T12:01:00.000Z",
    );

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() =>
      expect(useDeviceSessionStore.getState().activeCallId).toBe("call-42"),
    );
    expect(useDeviceSessionStore.getState().activeCallMode).toBe("video");
    expect(useDeviceSessionStore.getState().ring).toBeNull();
    expect(post).toHaveBeenCalledWith(
      "/device/calls/call-42/invitations/respond",
      { response: "accept" },
    );
  });

  it("clears a stored credential only when token exchange returns 401", async () => {
    writeDeviceCredential({
      deviceId: "33333333-3333-4333-8333-333333333333",
      credential: "revoked-credential",
      internalId: "NORTHS-0042",
      label: "Bay 3",
    });
    post.mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 401 },
    });

    renderProvider();

    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    await waitFor(() =>
      expect(window.localStorage.getItem("fieldline.device")).toBeNull(),
    );
    expect(screen.getByTestId("status")).toHaveTextContent("idle");
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it("clears a stored credential when token exchange returns 403", async () => {
    writeDeviceCredential({
      deviceId: "33333333-3333-4333-8333-333333333333",
      credential: "forbidden-credential",
      internalId: "NORTHS-0042",
      label: "Bay 3",
    });
    post.mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 403 },
    });

    renderProvider();

    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    await waitFor(() =>
      expect(window.localStorage.getItem("fieldline.device")).toBeNull(),
    );
    expect(screen.getByTestId("status")).toHaveTextContent("idle");
  });

  it("keeps the credential and retries after a network failure", async () => {
    writeDeviceCredential({
      deviceId: "33333333-3333-4333-8333-333333333333",
      credential: "credential",
      internalId: "NORTHS-0042",
      label: "Bay 3",
    });
    post.mockRejectedValueOnce(new Error("offline"));

    renderProvider();

    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    expect(window.localStorage.getItem("fieldline.device")).not.toBeNull();
    expect(screen.getByTestId("status")).toHaveTextContent("reconnecting");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
    expect(FakeWebSocket.instances[0].url).toContain("device-token-2");
  });

  it("keeps the credential and retries after a 5xx token response", async () => {
    writeDeviceCredential({
      deviceId: "33333333-3333-4333-8333-333333333333",
      credential: "credential",
      internalId: "NORTHS-0042",
      label: "Bay 3",
    });
    post.mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 503 },
    });

    renderProvider();

    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    expect(window.localStorage.getItem("fieldline.device")).not.toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
  });

  it("dismisses only the matching active call and ring when the host ends it", async () => {
    writeDeviceCredential({
      deviceId: "33333333-3333-4333-8333-333333333333",
      credential: "credential",
      internalId: "NORTHS-0042",
      label: "Bay 3",
    });
    renderProvider();
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
    const socket = FakeWebSocket.instances[0];
    act(() => {
      socket.open();
      useDeviceSessionStore.getState().setActiveCall("call-42", "video");
      useDeviceSessionStore.getState().setRing({
        callId: "call-42",
        callerUserId: "user-1",
        callerDeviceId: null,
        callerName: "Field Operator",
        agenda: "Inspect hydraulic pressure",
        mode: "video",
        recordingMode: "off",
        expiresInSeconds: 60,
        expiresAt: "2026-08-21T12:01:00.000Z",
      });
      socket.receive({
        type: "call.ended",
        deviceId: "33333333-3333-4333-8333-333333333333",
        organizationId: "organization-1",
        occurredAt: "2026-08-21T12:00:10.000Z",
        payload: {
          callId: "another-call",
          status: "ended",
          endReason: "host_ended",
          endedAt: "2026-08-21T12:00:10.000Z",
        },
      });
    });
    expect(useDeviceSessionStore.getState().activeCallId).toBe("call-42");
    expect(useDeviceSessionStore.getState().ring?.callId).toBe("call-42");

    act(() => {
      socket.receive({
        type: "call.ended",
        deviceId: "33333333-3333-4333-8333-333333333333",
        organizationId: "organization-1",
        occurredAt: "2026-08-21T12:00:11.000Z",
        payload: {
          callId: "call-42",
          status: "ended",
          endReason: "host_ended",
          endedAt: "2026-08-21T12:00:11.000Z",
        },
      });
    });

    expect(useDeviceSessionStore.getState().activeCallId).toBeNull();
    expect(useDeviceSessionStore.getState().activeCallMode).toBeNull();
    expect(useDeviceSessionStore.getState().ring).toBeNull();
    expect(screen.getByTestId("end-notice")).toHaveTextContent("host_ended");
  });

  it("refreshes at 80% of the token TTL and reconnects with the new token", async () => {
    writeDeviceCredential({
      deviceId: "33333333-3333-4333-8333-333333333333",
      credential: "credential",
      internalId: null,
      label: "Bay 3",
    });
    renderProvider();
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
    expect(FakeWebSocket.instances[0].url).toContain("device-token-1");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(720_000);
    });
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2));
    expect(FakeWebSocket.instances[1].url).toContain("device-token-2");
    expect(
      post.mock.calls.filter(([url]) => url === "/device-auth/token"),
    ).toHaveLength(2);
  });

  it("refreshes a near-expiry token before reconnecting the gateway", async () => {
    writeDeviceCredential({
      deviceId: "33333333-3333-4333-8333-333333333333",
      credential: "credential",
      internalId: null,
      label: "Bay 3",
    });
    renderProvider();
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
    act(() => {
      useDeviceSessionStore
        .getState()
        .setAccessToken(
          "stale-token",
          new Date(Date.now() + 10_000).toISOString(),
        );
      FakeWebSocket.instances[0].close(1006);
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2));
    expect(FakeWebSocket.instances[1].url).toContain("device-token-2");
  });

  it("ignores a rejected token exchange from a superseded lifecycle", async () => {
    let rejectOld!: (error: unknown) => void;
    post.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectOld = reject;
        }),
    );
    writeDeviceCredential({
      deviceId: "33333333-3333-4333-8333-333333333333",
      credential: "old-credential",
      internalId: null,
      label: "Old device",
    });
    renderProvider();
    await waitFor(() => expect(post).toHaveBeenCalledOnce());

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(screen.getByRole("button", { name: "Disconnect" }));
    writeDeviceCredential({
      deviceId: "44444444-4444-4444-8444-444444444444",
      credential: "new-credential",
      internalId: null,
      label: "New device",
    });
    await user.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));

    await act(async () => {
      rejectOld({ isAxiosError: true, response: { status: 401 } });
      await Promise.resolve();
    });
    expect(
      JSON.parse(window.localStorage.getItem("fieldline.device") ?? "{}"),
    ).toMatchObject({ credential: "new-credential" });
    expect(FakeWebSocket.instances).toHaveLength(1);
  });
});
