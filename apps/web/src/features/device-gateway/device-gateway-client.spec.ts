import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeviceGatewayClient } from "./device-gateway-client";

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
    if (this.readyState === 3) return;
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
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

beforeEach(() => {
  vi.useFakeTimers();
  FakeWebSocket.instances = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("DeviceGatewayClient", () => {
  it("starts the session and heartbeats at the server-advertised interval", async () => {
    const statuses: string[] = [];
    const client = new DeviceGatewayClient({
      WebSocketImpl,
      buildUrl: (token) => `ws://gateway.test?access_token=${token}`,
      getAccessToken: async () => "token-one",
      handlers: { onStatusChange: (status) => statuses.push(status) },
    });

    client.start();
    await flush();
    const socket = FakeWebSocket.instances[0];
    expect(socket.url).toContain("token-one");
    socket.open();
    expect(socket.sent).toEqual([JSON.stringify({ type: "session.start" })]);
    socket.receive({
      type: "gateway.ready",
      heartbeatIntervalSeconds: 7,
      serverTime: new Date().toISOString(),
    });
    expect(statuses.at(-1)).toBe("online");

    await vi.advanceTimersByTimeAsync(6_999);
    expect(socket.sent).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(socket.sent.at(-1)).toBe(JSON.stringify({ type: "heartbeat" }));
    client.stop();
  });

  it("uses growing capped jittered reconnect delays", async () => {
    vi.spyOn(Math, "random").mockReturnValue(1);
    const client = new DeviceGatewayClient({
      WebSocketImpl,
      buildUrl: (token) => `ws://gateway.test/${token}`,
      getAccessToken: async () => "token",
      handlers: {},
      minReconnectDelayMs: 100,
      maxReconnectDelayMs: 400,
    });
    client.start();
    await flush();

    FakeWebSocket.instances[0].close(1006);
    await vi.advanceTimersByTimeAsync(99);
    expect(FakeWebSocket.instances).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(FakeWebSocket.instances).toHaveLength(2);

    FakeWebSocket.instances[1].close(1006);
    await vi.advanceTimersByTimeAsync(200);
    await flush();
    expect(FakeWebSocket.instances).toHaveLength(3);
    FakeWebSocket.instances[2].close(1006);
    await vi.advanceTimersByTimeAsync(400);
    await flush();
    expect(FakeWebSocket.instances).toHaveLength(4);
    FakeWebSocket.instances[3].close(1006);
    await vi.advanceTimersByTimeAsync(400);
    await flush();
    expect(FakeWebSocket.instances).toHaveLength(5);
    client.stop();
  });

  it("does not reconnect a revoked credential", async () => {
    const revoked = vi.fn();
    const client = new DeviceGatewayClient({
      WebSocketImpl,
      buildUrl: () => "ws://gateway.test",
      getAccessToken: async () => "token",
      handlers: { onRevoked: revoked },
      minReconnectDelayMs: 10,
    });
    client.start();
    await flush();
    FakeWebSocket.instances[0].close(4001);
    await vi.runAllTimersAsync();
    expect(revoked).toHaveBeenCalledOnce();
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it("reconnects immediately with a fresh token and stop removes all timers", async () => {
    const tokens = ["first", "second"];
    const getAccessToken = vi.fn(async () => tokens.shift() ?? "later");
    const client = new DeviceGatewayClient({
      WebSocketImpl,
      buildUrl: (token) => `ws://gateway.test/${token}`,
      getAccessToken,
      handlers: {},
      minReconnectDelayMs: 100,
    });
    client.start();
    await flush();
    const first = FakeWebSocket.instances[0];
    first.open();
    first.receive({
      type: "gateway.ready",
      heartbeatIntervalSeconds: 1,
      serverTime: new Date().toISOString(),
    });
    client.reconnectNow();
    await flush();
    expect(first.readyState).toBe(3);
    expect(FakeWebSocket.instances[1].url).toContain("second");
    expect(getAccessToken).toHaveBeenCalledTimes(2);

    FakeWebSocket.instances[1].close(1006);
    client.stop();
    await vi.runAllTimersAsync();
    expect(FakeWebSocket.instances).toHaveLength(2);
  });
});
