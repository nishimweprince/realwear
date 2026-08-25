import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { createClient, type RedisClientType } from 'redis';
import { IsNull, LessThan, Not, Repository } from 'typeorm';
import { WebSocket, WebSocketServer } from 'ws';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  ConversationParticipant,
  MessagingSocketTicket,
  OrganizationStatus,
  User,
  UserStatus,
} from '../database/entities';
import { MessageCommandService } from './message-command.service';

interface MessagingGatewayEvent {
  type: string;
  organizationId: string;
  recipientUserIds: string[];
  payload: Record<string, unknown>;
  occurredAt: string;
}

type LiveSocket = {
  socket: WebSocket;
  user: AuthenticatedUser;
  sessionId: string;
  lastHeartbeatAt: number;
  typingEvents: number[];
};

@Injectable()
export class MessagingGatewayService implements OnModuleDestroy {
  private readonly logger = new Logger(MessagingGatewayService.name);
  private readonly sessions = new Map<string, Set<LiveSocket>>();
  private readonly messageEventsByUser = new Map<string, number[]>();
  private server?: WebSocketServer;
  private publisher?: RedisClientType;
  private subscriber?: RedisClientType;
  private sweepTimer?: NodeJS.Timeout;
  private attached = false;
  private shuttingDown = false;

  constructor(
    @InjectRepository(MessagingSocketTicket)
    private readonly tickets: Repository<MessagingSocketTicket>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(ConversationParticipant)
    private readonly participants: Repository<ConversationParticipant>,
    private readonly config: ConfigService,
    private readonly messageCommands: MessageCommandService,
  ) {}

  attach(httpServer: Server) {
    if (this.attached) return;
    this.attached = true;
    this.server = new WebSocketServer({ noServer: true });
    httpServer.on('upgrade', (request, socket, head) => {
      const url = new URL(request.url ?? '/', 'http://gateway.local');
      if (!url.pathname.startsWith('/messaging-gateway')) return;
      const ticket = url.searchParams.get('ticket');
      if (!ticket) {
        this.rejectUpgrade(socket);
        return;
      }
      void this.consumeTicket(ticket)
        .then((user) => {
          this.server!.handleUpgrade(request, socket, head, (websocket) => {
            void this.connected(websocket, user);
          });
        })
        .catch(() => this.rejectUpgrade(socket));
    });
    // Accept upgrades while the Redis client establishes its shared fanout.
    // Durable state remains in PostgreSQL and local dispatch covers one node.
    void this.connectRedis();
    const interval =
      this.config.get<number>('MESSAGING_HEARTBEAT_INTERVAL_SECONDS', 25) *
      1000;
    this.sweepTimer = setInterval(() => void this.sweep(), interval);
  }

  async issueTicket(user: AuthenticatedUser) {
    const raw = randomBytes(32).toString('base64url');
    const ttlSeconds = this.config.get<number>(
      'MESSAGING_SOCKET_TICKET_TTL_SECONDS',
      60,
    );
    await this.tickets.save({
      organizationId: user.organizationId,
      userId: user.id,
      tokenHash: this.hash(raw),
      expiresAt: new Date(Date.now() + ttlSeconds * 1000),
      consumedAt: null,
    });
    return {
      ticket: raw,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
    };
  }

  async publishConversationEvent(
    organizationId: string,
    recipientUserIds: string[],
    type: string,
    payload: Record<string, unknown>,
  ) {
    const event: MessagingGatewayEvent = {
      type,
      organizationId,
      recipientUserIds: [...new Set(recipientUserIds)],
      payload,
      occurredAt: new Date().toISOString(),
    };
    if (this.publisher?.isReady) {
      await this.publisher.publish(
        'fieldline:messaging-events',
        JSON.stringify(event),
      );
    } else {
      this.dispatch(event);
    }
  }

  disconnectUser(userId: string, reason: string) {
    for (const live of this.sessions.get(userId) ?? []) {
      live.socket.close(4001, reason.slice(0, 120));
    }
  }

  disconnectOrganization(organizationId: string, reason: string) {
    for (const sockets of this.sessions.values()) {
      for (const live of sockets) {
        if (live.user.organizationId === organizationId) {
          live.socket.close(4001, reason.slice(0, 120));
        }
      }
    }
  }

  async onModuleDestroy() {
    this.shuttingDown = true;
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    for (const sockets of this.sessions.values()) {
      for (const live of sockets) live.socket.close(1001, 'server_shutdown');
    }
    this.server?.close();
    await Promise.all([
      this.publisher?.isOpen ? this.publisher.quit() : undefined,
      this.subscriber?.isOpen ? this.subscriber.quit() : undefined,
    ]);
  }

  private async consumeTicket(raw: string): Promise<AuthenticatedUser> {
    if (raw.length > 128) throw new Error('invalid');
    const result = await this.tickets
      .createQueryBuilder()
      .update(MessagingSocketTicket)
      .set({ consumedAt: new Date() })
      .where('"tokenHash" = :tokenHash', { tokenHash: this.hash(raw) })
      .andWhere('"consumedAt" IS NULL')
      .andWhere('"expiresAt" > NOW()')
      .returning(['organizationId', 'userId'])
      .execute();
    const rawRows: unknown = result.raw;
    const consumed = (Array.isArray(rawRows) ? rawRows[0] : undefined) as
      { organizationId: string; userId: string } | undefined;
    if (!consumed) throw new Error('invalid');
    const user = await this.users.findOne({
      where: {
        id: consumed.userId,
        organizationId: consumed.organizationId,
        status: UserStatus.Active,
      },
      relations: { organization: true, roles: true },
    });
    if (
      !user ||
      user.organization.status !== OrganizationStatus.Active ||
      !user.roles.some((role) =>
        role.permissions.some(
          (permission) => permission.key === 'message.read',
        ),
      )
    ) {
      throw new Error('inactive');
    }
    const permissions = [
      ...new Set(
        user.roles.flatMap((role) =>
          role.permissions.map((permission) => permission.key),
        ),
      ),
    ];
    return {
      id: user.id,
      organizationId: user.organizationId,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      organizationName: user.organization.name,
      organizationSlug: user.organization.slug,
      roles: user.roles.map((role) => role.name),
      permissions,
    };
  }

  private async connected(socket: WebSocket, user: AuthenticatedUser) {
    const live: LiveSocket = {
      socket,
      user,
      sessionId: randomUUID(),
      lastHeartbeatAt: Date.now(),
      typingEvents: [],
    };
    const set = this.sessions.get(user.id) ?? new Set<LiveSocket>();
    set.add(live);
    this.sessions.set(user.id, set);
    await this.updatePresence(live, true);
    const onlineUserIds = await this.onlineSharedUserIds(
      user.organizationId,
      user.id,
    );
    socket.send(
      JSON.stringify({
        type: 'connection.ready',
        heartbeatIntervalSeconds: this.config.get<number>(
          'MESSAGING_HEARTBEAT_INTERVAL_SECONDS',
          25,
        ),
        serverTime: new Date().toISOString(),
        onlineUserIds,
      }),
    );
    socket.on('message', (raw) => {
      const text = Buffer.isBuffer(raw)
        ? raw.toString('utf8')
        : Array.isArray(raw)
          ? Buffer.concat(raw).toString('utf8')
          : Buffer.from(raw).toString('utf8');
      if (Buffer.byteLength(text, 'utf8') > 24_576) {
        socket.close(1009, 'message_too_large');
        return;
      }
      void this.message(live, text);
    });
    socket.on('close', () => void this.disconnected(live));
    socket.on('error', () => undefined);
  }

  private async message(live: LiveSocket, raw: string) {
    let message: {
      type?: string;
      conversationId?: string;
      clientMessageId?: string;
      body?: unknown;
    };
    try {
      message = JSON.parse(raw) as typeof message;
    } catch {
      this.sendError(live, 'invalid_json');
      return;
    }
    if (message.type === 'heartbeat') {
      live.lastHeartbeatAt = Date.now();
      await this.updatePresence(live, true, false);
      live.socket.send(
        JSON.stringify({
          type: 'heartbeat.ack',
          serverTime: new Date().toISOString(),
        }),
      );
      return;
    }
    if (message.type === 'message.send') {
      await this.sendMessage(live, message);
      return;
    }
    if (
      !['typing.started', 'typing.stopped'].includes(message.type ?? '') ||
      !message.conversationId ||
      !/^[0-9a-f-]{36}$/i.test(message.conversationId)
    ) {
      this.sendError(live, 'unsupported_message');
      return;
    }
    const now = Date.now();
    live.typingEvents = live.typingEvents.filter((at) => now - at < 10_000);
    if (live.typingEvents.length >= 20) {
      this.sendError(live, 'rate_limited');
      return;
    }
    live.typingEvents.push(now);
    const membership = await this.participants.findOne({
      where: {
        organizationId: live.user.organizationId,
        conversationId: message.conversationId,
        userId: live.user.id,
      },
    });
    if (!membership) {
      this.sendError(live, 'conversation_forbidden');
      return;
    }
    const recipients = await this.conversationMemberIds(
      live.user.organizationId,
      message.conversationId,
    );
    await this.publishConversationEvent(
      live.user.organizationId,
      recipients.filter((id) => id !== live.user.id),
      message.type!,
      { conversationId: message.conversationId, userId: live.user.id },
    );
  }

  private async sendMessage(
    live: LiveSocket,
    message: {
      conversationId?: string;
      clientMessageId?: string;
      body?: unknown;
    },
  ) {
    const clientMessageId = message.clientMessageId ?? '';
    const now = Date.now();
    const messageEvents = (
      this.messageEventsByUser.get(live.user.id) ?? []
    ).filter((at) => now - at < 60_000);
    if (messageEvents.length >= 120) {
      this.sendMessageRejection(live, clientMessageId, 'rate_limited', true);
      return;
    }
    messageEvents.push(now);
    this.messageEventsByUser.set(live.user.id, messageEvents);
    try {
      const result = await this.messageCommands.send(
        live.user,
        message.conversationId ?? '',
        {
          clientMessageId,
          body: message.body as string,
        },
      );
      await this.publishConversationEvent(
        live.user.organizationId,
        result.recipientUserIds,
        'message.created',
        {
          conversationId: result.message.conversationId,
          message: result.message,
        },
      );
    } catch (error) {
      if (error instanceof BadRequestException) {
        this.sendMessageRejection(live, clientMessageId, 'invalid_message');
      } else if (error instanceof ForbiddenException) {
        this.sendMessageRejection(live, clientMessageId, 'send_forbidden');
      } else if (error instanceof NotFoundException) {
        this.sendMessageRejection(
          live,
          clientMessageId,
          'conversation_forbidden',
        );
      } else {
        this.logger.error(
          `WebSocket message persistence failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
        this.sendMessageRejection(
          live,
          clientMessageId,
          'temporarily_unavailable',
          true,
        );
      }
    }
  }

  private async disconnected(live: LiveSocket) {
    const set = this.sessions.get(live.user.id);
    set?.delete(live);
    if (set?.size === 0) this.sessions.delete(live.user.id);
    if (!this.shuttingDown) await this.updatePresence(live, false);
  }

  private async updatePresence(
    live: LiveSocket,
    connected: boolean,
    announce = true,
  ) {
    let online = connected;
    if (this.publisher?.isReady) {
      const key = `fieldline:messaging:presence:${live.user.id}`;
      const now = Date.now();
      if (connected) {
        const staleAt =
          now +
          this.config.get<number>('MESSAGING_PRESENCE_TTL_SECONDS', 75) * 1000;
        await this.publisher.zAdd(key, {
          score: staleAt,
          value: live.sessionId,
        });
        await this.publisher.expire(key, 180);
      } else {
        await this.publisher.zRem(key, live.sessionId);
      }
      await this.publisher.zRemRangeByScore(key, 0, now);
      online = (await this.publisher.zCard(key)) > 0;
    } else if (!connected) {
      online = (this.sessions.get(live.user.id)?.size ?? 0) > 0;
    }
    if (!announce) return;
    const recipients = (
      await this.sharedUserIds(live.user.organizationId, live.user.id)
    ).filter((userId) => userId !== live.user.id);
    await this.publishConversationEvent(
      live.user.organizationId,
      recipients,
      'presence.changed',
      { userId: live.user.id, online },
    );
  }

  private async sweep() {
    const staleAfter =
      this.config.get<number>('MESSAGING_PRESENCE_TTL_SECONDS', 75) * 1000;
    for (const [userId, sockets] of this.sessions) {
      const user = await this.users.findOne({
        where: { id: userId, status: UserStatus.Active },
        relations: { organization: true },
      });
      const inactive =
        !user || user.organization.status !== OrganizationStatus.Active;
      for (const live of sockets) {
        if (inactive) live.socket.close(4001, 'session_inactive');
        else if (Date.now() - live.lastHeartbeatAt > staleAfter) {
          live.socket.close(4000, 'heartbeat_stale');
        }
      }
    }
    await this.tickets.delete([
      { expiresAt: LessThan(new Date()) },
      { consumedAt: Not(IsNull()) },
    ]);
    const messageCutoff = Date.now() - 60_000;
    for (const [userId, events] of this.messageEventsByUser) {
      const current = events.filter((at) => at > messageCutoff);
      if (current.length) this.messageEventsByUser.set(userId, current);
      else this.messageEventsByUser.delete(userId);
    }
  }

  private dispatch(event: MessagingGatewayEvent) {
    const outgoing = JSON.stringify({
      type: event.type,
      ...event.payload,
      occurredAt: event.occurredAt,
    });
    for (const userId of event.recipientUserIds) {
      for (const live of this.sessions.get(userId) ?? []) {
        if (
          live.user.organizationId === event.organizationId &&
          live.socket.readyState === WebSocket.OPEN
        ) {
          live.socket.send(outgoing);
        }
      }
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
      await this.subscriber.subscribe(
        'fieldline:messaging-events',
        (message) => {
          try {
            this.dispatch(JSON.parse(message) as MessagingGatewayEvent);
          } catch {
            this.logger.warn('Ignored malformed messaging event');
          }
        },
      );
    } catch (error) {
      this.logger.warn(
        `Messaging Redis fanout unavailable: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }

  private conversationMemberIds(
    organizationId: string,
    conversationId: string,
  ) {
    return this.participants
      .find({ where: { organizationId, conversationId } })
      .then((rows) => rows.map((row) => row.userId));
  }

  private async sharedUserIds(organizationId: string, userId: string) {
    const rows = await this.participants
      .createQueryBuilder('mine')
      .innerJoin(
        ConversationParticipant,
        'shared',
        'shared."conversationId" = mine."conversationId" AND shared."deletedAt" IS NULL',
      )
      .select('DISTINCT shared."userId"', 'userId')
      .where('mine."organizationId" = :organizationId', { organizationId })
      .andWhere('mine."userId" = :userId', { userId })
      .andWhere('mine."deletedAt" IS NULL')
      .getRawMany<{ userId: string }>();
    return rows.map((row) => row.userId);
  }

  private async onlineSharedUserIds(organizationId: string, userId: string) {
    const shared = (await this.sharedUserIds(organizationId, userId)).filter(
      (candidate) => candidate !== userId,
    );
    const online: string[] = [];
    for (const candidate of shared) {
      if (this.publisher?.isReady) {
        const key = `fieldline:messaging:presence:${candidate}`;
        await this.publisher.zRemRangeByScore(key, 0, Date.now());
        if ((await this.publisher.zCard(key)) > 0) online.push(candidate);
      } else if ((this.sessions.get(candidate)?.size ?? 0) > 0) {
        online.push(candidate);
      }
    }
    return online;
  }

  private sendError(live: LiveSocket, code: string) {
    if (live.socket.readyState === WebSocket.OPEN) {
      live.socket.send(JSON.stringify({ type: 'gateway.error', code }));
    }
  }

  private sendMessageRejection(
    live: LiveSocket,
    clientMessageId: string,
    code: string,
    retryable = false,
  ) {
    if (live.socket.readyState === WebSocket.OPEN) {
      live.socket.send(
        JSON.stringify({
          type: 'message.rejected',
          clientMessageId,
          code,
          retryable,
        }),
      );
    }
  }

  private rejectUpgrade(socket: import('node:stream').Duplex) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
  }

  private hash(value: string) {
    return createHash('sha256').update(value).digest('hex');
  }
}
