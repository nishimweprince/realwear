import type {
  DeviceGatewayEventMessage,
  DeviceGatewayReadyMessage,
} from "../../api/types";
import type { DeviceGatewayStatus } from "../../stores/device-session-store";
import { fullJitterDelay } from "../../lib/full-jitter";

type WebSocketConstructor = new (url: string) => WebSocket;

export interface DeviceGatewayClientOptions {
  buildUrl: (token: string) => string;
  getAccessToken: () => Promise<string>;
  handlers: {
    onStatusChange?: (status: DeviceGatewayStatus) => void;
    onReady?: (message: DeviceGatewayReadyMessage) => void;
    onEvent?: (message: DeviceGatewayEventMessage) => void;
    onRevoked?: () => void;
  };
  WebSocketImpl?: WebSocketConstructor;
  minReconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
  random?: () => number;
}

export class DeviceGatewayClient {
  private readonly options: DeviceGatewayClientOptions;
  private readonly WebSocketImpl: WebSocketConstructor;
  private readonly minReconnectDelayMs: number;
  private readonly maxReconnectDelayMs: number;
  private readonly random: () => number;
  private socket: WebSocket | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private attempt = 0;
  private generation = 0;

  constructor(options: DeviceGatewayClientOptions) {
    this.options = options;
    this.WebSocketImpl = options.WebSocketImpl ?? WebSocket;
    this.minReconnectDelayMs = options.minReconnectDelayMs ?? 1_000;
    this.maxReconnectDelayMs = options.maxReconnectDelayMs ?? 30_000;
    this.random = options.random ?? Math.random;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.attempt = 0;
    void this.connect("connecting");
  }

  stop(): void {
    this.running = false;
    this.generation += 1;
    this.clearTimers();
    const socket = this.socket;
    this.socket = null;
    if (socket && socket.readyState < 2) socket.close();
    this.options.handlers.onStatusChange?.("closed");
  }

  reconnectNow(): void {
    if (!this.running) {
      this.start();
      return;
    }
    this.attempt = 0;
    this.generation += 1;
    this.clearTimers();
    const socket = this.socket;
    this.socket = null;
    if (socket && socket.readyState < 2) socket.close();
    void this.connect("connecting");
  }

  private async connect(status: DeviceGatewayStatus) {
    if (!this.running) return;
    const generation = ++this.generation;
    this.options.handlers.onStatusChange?.(status);
    try {
      const token = await this.options.getAccessToken();
      if (!this.running || generation !== this.generation) return;
      const socket = new this.WebSocketImpl(this.options.buildUrl(token));
      this.socket = socket;
      socket.addEventListener("open", () => {
        if (!this.isCurrent(socket, generation)) return;
        socket.send(JSON.stringify({ type: "session.start" }));
      });
      socket.addEventListener("message", (event) => {
        if (!this.isCurrent(socket, generation)) return;
        this.handleMessage(socket, event.data);
      });
      socket.addEventListener("close", (event) => {
        if (!this.isCurrent(socket, generation)) return;
        this.socket = null;
        this.clearHeartbeat();
        if (event.code === 4001) {
          this.running = false;
          this.clearReconnect();
          this.options.handlers.onStatusChange?.("revoked");
          this.options.handlers.onRevoked?.();
          return;
        }
        this.scheduleReconnect();
      });
      socket.addEventListener("error", () => undefined);
    } catch {
      if (this.running && generation === this.generation) {
        this.scheduleReconnect();
      }
    }
  }

  private handleMessage(socket: WebSocket, raw: unknown) {
    if (typeof raw !== "string") return;
    let message: DeviceGatewayReadyMessage | DeviceGatewayEventMessage;
    try {
      message = JSON.parse(raw) as typeof message;
    } catch {
      return;
    }
    if (message.type === "gateway.ready") {
      const ready = message as DeviceGatewayReadyMessage;
      this.attempt = 0;
      this.clearHeartbeat();
      const intervalMs = Math.max(1, ready.heartbeatIntervalSeconds) * 1_000;
      this.heartbeatTimer = setInterval(() => {
        if (socket.readyState === 1) {
          socket.send(JSON.stringify({ type: "heartbeat" }));
        }
      }, intervalMs);
      this.options.handlers.onStatusChange?.("online");
      this.options.handlers.onReady?.(ready);
      return;
    }
    this.options.handlers.onEvent?.(message as DeviceGatewayEventMessage);
  }

  private scheduleReconnect() {
    if (!this.running || this.reconnectTimer) return;
    this.options.handlers.onStatusChange?.("reconnecting");
    const delay = fullJitterDelay(
      this.attempt,
      this.minReconnectDelayMs,
      this.maxReconnectDelayMs,
      this.random,
    );
    this.attempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect("reconnecting");
    }, delay);
  }

  private isCurrent(socket: WebSocket, generation: number) {
    return (
      this.running && this.socket === socket && this.generation === generation
    );
  }

  private clearHeartbeat() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  private clearReconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private clearTimers() {
    this.clearHeartbeat();
    this.clearReconnect();
  }
}
