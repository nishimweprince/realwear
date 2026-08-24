import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { createClient, type RedisClientType } from 'redis';
import { IsNull, Repository } from 'typeorm';
import { WebSocket, WebSocketServer } from 'ws';
import {
  Device,
  DeviceCredential,
  DeviceSession,
  DeviceStatus,
} from '../database/entities';
import type {
  AuthenticatedDevice,
  DeviceAccessTokenPayload,
} from './device-auth.types';

export interface DeviceGatewayEvent {
  type: string;
  deviceId: string;
  organizationId: string;
  payload: Record<string, unknown>;
  occurredAt: string;
}

type LiveSocket = {
  socket: WebSocket;
  device: AuthenticatedDevice;
  sessionId: string;
  lastHeartbeatAt: number;
  lastSeenWriteAt: number;
};

@Injectable()
export class DeviceGatewayService implements OnModuleDestroy {
  private readonly logger = new Logger(DeviceGatewayService.name);
  private readonly sessions = new Map<string, Set<LiveSocket>>();
  private server?: WebSocketServer;
  private publisher?: RedisClientType;
  private subscriber?: RedisClientType;
  private attached = false;
  private sweepTimer?: NodeJS.Timeout;

  constructor(
    @InjectRepository(Device) private readonly devices: Repository<Device>,
    @InjectRepository(DeviceCredential)
    private readonly credentials: Repository<DeviceCredential>,
    @InjectRepository(DeviceSession)
    private readonly persistedSessions: Repository<DeviceSession>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async attach(httpServer: Server) {
    if (this.attached) return;
    this.attached = true;
    await this.rebuildPresenceFromLiveSessions();
    this.server = new WebSocketServer({ noServer: true });
    httpServer.on('upgrade', (request, socket, head) => {
      const url = new URL(request.url ?? '/', 'http://gateway.local');
      if (!url.pathname.startsWith('/device-gateway')) return;
      const authorization = request.headers.authorization;
      const headerToken = authorization?.startsWith('Bearer ')
        ? authorization.slice(7)
        : undefined;
      // Browser WebSocket handshakes cannot carry an Authorization header.
      // Keep the native client's header path authoritative and accept a query
      // token only as the browser-compatible fallback.
      const token =
        headerToken ?? url.searchParams.get('access_token') ?? undefined;
      if (!token) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      void this.authenticate(token)
        .then((device) => {
          this.server!.handleUpgrade(request, socket, head, (websocket) => {
            void this.connected(
              websocket,
              device,
              request.headers['x-device-app-version'],
            );
          });
        })
        .catch(() => {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
        });
    });
    // WebSocket upgrades must not wait behind Redis' reconnect loop. Until the
    // shared fanout is ready, a single process continues with local dispatch.
    void this.connectRedis();
    this.sweepTimer = setInterval(
      () => this.closeStaleLiveSessions(),
      this.config.get<number>('DEVICE_HEARTBEAT_INTERVAL_SECONDS', 30) * 1000,
    );
  }

  async publishDeviceEvent(
    deviceId: string,
    organizationId: string,
    type: string,
    payload: Record<string, unknown>,
  ) {
    const event: DeviceGatewayEvent = {
      type,
      deviceId,
      organizationId,
      payload,
      occurredAt: new Date().toISOString(),
    };
    if (this.publisher?.isReady) {
      await this.publisher.publish(
        'fieldline:device-events',
        JSON.stringify(event),
      );
    } else {
      this.dispatch(event);
    }
  }

  disconnectDevice(deviceId: string, reason: string) {
    for (const live of this.sessions.get(deviceId) ?? []) {
      live.socket.close(4001, reason.slice(0, 120));
    }
  }

  isOnline(deviceId: string) {
    const offlineAfter =
      this.config.get<number>('DEVICE_OFFLINE_AFTER_SECONDS', 90) * 1000;
    return [...(this.sessions.get(deviceId) ?? [])].some(
      (session) => Date.now() - session.lastHeartbeatAt <= offlineAfter,
    );
  }

  async rebuildPresenceFromLiveSessions() {
    const now = new Date();
    await this.persistedSessions.update(
      { disconnectedAt: IsNull() },
      { disconnectedAt: now },
    );
    await this.devices
      .query(
        `UPDATE devices d
       SET status = CASE
         WHEN EXISTS (SELECT 1 FROM device_credentials c WHERE c."deviceId" = d.id) THEN 'offline'::devices_status_enum
         ELSE 'unprovisioned'::devices_status_enum
       END
       WHERE d."deletedAt" IS NULL`,
      )
      .catch(async () => {
        const devices = await this.devices.find();
        for (const device of devices) {
          device.status = (await this.credentials.exists({
            where: { deviceId: device.id },
          }))
            ? DeviceStatus.Offline
            : DeviceStatus.Unprovisioned;
          await this.devices.save(device);
        }
      });
  }

  async onModuleDestroy() {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    this.server?.close();
    await Promise.all([
      this.publisher?.isOpen ? this.publisher.quit() : undefined,
      this.subscriber?.isOpen ? this.subscriber.quit() : undefined,
    ]);
  }

  private closeStaleLiveSessions() {
    const staleAfter =
      this.config.get<number>('DEVICE_OFFLINE_AFTER_SECONDS', 90) * 1000;
    for (const sessions of this.sessions.values()) {
      for (const live of sessions) {
        if (Date.now() - live.lastHeartbeatAt > staleAfter) {
          live.socket.close(4000, 'heartbeat_stale');
        }
      }
    }
  }

  private async authenticate(token: string): Promise<AuthenticatedDevice> {
    const payload = await this.jwt.verifyAsync<DeviceAccessTokenPayload>(
      token,
      {
        secret: this.config.getOrThrow<string>('DEVICE_JWT_SECRET'),
        audience: 'device',
      },
    );
    const match = /^device:([0-9a-f-]{36})$/i.exec(payload.sub);
    if (payload.aud !== 'device' || payload.type !== 'access' || !match)
      throw new Error('invalid');
    const credential = await this.credentials.findOne({
      where: { deviceId: match[1], organizationId: payload.organizationId },
    });
    const device = credential
      ? await this.devices.findOne({
          where: { id: match[1], organizationId: payload.organizationId },
        })
      : null;
    if (!credential || !device) throw new Error('revoked');
    return {
      id: device.id,
      organizationId: device.organizationId,
      contactId: device.contactId,
      label: device.label,
      capabilities: credential.capabilities,
      principalType: 'device',
    };
  }

  private async connected(
    socket: WebSocket,
    device: AuthenticatedDevice,
    versionHeader: string | string[] | undefined,
  ) {
    const now = new Date();
    const sessionId = randomUUID();
    const appVersion = Array.isArray(versionHeader)
      ? versionHeader[0]
      : versionHeader;
    const persisted = await this.persistedSessions.save({
      organizationId: device.organizationId,
      deviceId: device.id,
      gatewaySessionId: sessionId,
      connectedAt: now,
      lastHeartbeatAt: now,
      disconnectedAt: null,
      appVersion: appVersion?.slice(0, 40) ?? null,
    });
    const live: LiveSocket = {
      socket,
      device,
      sessionId: persisted.id,
      lastHeartbeatAt: now.getTime(),
      lastSeenWriteAt: now.getTime(),
    };
    const set = this.sessions.get(device.id) ?? new Set<LiveSocket>();
    set.add(live);
    this.sessions.set(device.id, set);
    await this.devices.update(device.id, {
      status: DeviceStatus.Online,
      lastSeenAt: now,
      ...(appVersion ? { appVersion: appVersion.slice(0, 40) } : {}),
    });
    socket.send(
      JSON.stringify({
        type: 'gateway.ready',
        heartbeatIntervalSeconds: this.config.get<number>(
          'DEVICE_HEARTBEAT_INTERVAL_SECONDS',
          30,
        ),
        serverTime: now.toISOString(),
      }),
    );
    socket.on('message', (raw) => {
      const message = Buffer.isBuffer(raw)
        ? raw.toString('utf8')
        : Array.isArray(raw)
          ? Buffer.concat(raw).toString('utf8')
          : Buffer.from(raw).toString('utf8');
      void this.message(live, message);
    });
    socket.on('close', () => void this.disconnected(live));
    socket.on('error', () => undefined);
  }

  private async message(live: LiveSocket, raw: string) {
    let message: { type?: string; appVersion?: string };
    try {
      message = JSON.parse(raw) as typeof message;
    } catch {
      live.socket.send(
        JSON.stringify({ type: 'gateway.error', code: 'invalid_json' }),
      );
      return;
    }
    if (message.type !== 'heartbeat' && message.type !== 'session.start') {
      live.socket.send(
        JSON.stringify({ type: 'gateway.error', code: 'unsupported_message' }),
      );
      return;
    }
    const now = new Date();
    live.lastHeartbeatAt = now.getTime();
    await this.persistedSessions.update(live.sessionId, {
      lastHeartbeatAt: now,
      ...(message.appVersion
        ? { appVersion: message.appVersion.slice(0, 40) }
        : {}),
    });
    const boundedInterval =
      this.config.get<number>('DEVICE_HEARTBEAT_INTERVAL_SECONDS', 30) * 1000;
    if (now.getTime() - live.lastSeenWriteAt >= boundedInterval) {
      live.lastSeenWriteAt = now.getTime();
      await this.devices.update(live.device.id, {
        status: DeviceStatus.Online,
        lastSeenAt: now,
        ...(message.appVersion
          ? { appVersion: message.appVersion.slice(0, 40) }
          : {}),
      });
    }
    live.socket.send(
      JSON.stringify({ type: 'heartbeat.ack', serverTime: now.toISOString() }),
    );
  }

  private disconnected(live: LiveSocket) {
    const set = this.sessions.get(live.device.id);
    set?.delete(live);
    if (set?.size === 0) this.sessions.delete(live.device.id);
    // A socket close may only be a brief field-network interruption. Keep its
    // persisted session open so the jobs sweep, using the last heartbeat and
    // the configured grace window, owns the authoritative offline transition.
  }

  private dispatch(event: DeviceGatewayEvent) {
    for (const live of this.sessions.get(event.deviceId) ?? []) {
      if (live.socket.readyState === WebSocket.OPEN)
        live.socket.send(JSON.stringify(event));
    }
  }

  private async connectRedis() {
    const url = this.config.get<string>('REDIS_URL');
    if (!url) return;
    try {
      this.publisher = createClient({ url });
      this.subscriber = this.publisher.duplicate();
      this.publisher.on('error', (error: unknown) =>
        this.logger.warn(
          `Redis publisher: ${error instanceof Error ? error.message : 'unknown error'}`,
        ),
      );
      this.subscriber.on('error', (error: unknown) =>
        this.logger.warn(
          `Redis subscriber: ${error instanceof Error ? error.message : 'unknown error'}`,
        ),
      );
      await Promise.all([this.publisher.connect(), this.subscriber.connect()]);
      await this.subscriber.subscribe('fieldline:device-events', (message) => {
        try {
          this.dispatch(JSON.parse(message) as DeviceGatewayEvent);
        } catch {
          this.logger.warn('Ignored malformed device event');
        }
      });
    } catch (error) {
      this.logger.warn(
        `Redis fanout unavailable: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }
}
