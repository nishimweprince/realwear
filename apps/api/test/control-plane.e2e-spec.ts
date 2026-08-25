import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { WebSocket, type ClientOptions, type RawData } from 'ws';
import * as OTPAuth from 'otpauth';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { ASSET_PROVIDER } from '../src/assets/asset-provider';
import { FakeAssetProvider } from '../src/assets/fake-asset.provider';
import { configureApp } from '../src/configure-app';
import { FakeEmailProvider } from '../src/email/fake-email.provider';
import {
  AssetResourceType,
  AssetStatus,
  AssetType,
  AuditLog,
  Call,
  CallMode,
  CallStatus,
  CallInvitation,
  CallInvitee,
  CallAsset,
  ControlGrant,
  Device,
  DeviceSession,
  DeviceStatus,
  EmailDelivery,
  Organization,
  OrganizationPurgeStatus,
  PlatformAuditLog,
  RecordingMode,
  RecordingJob,
  RecordingJobStatus,
} from '../src/database/entities';
import { JobsService } from '../src/jobs/jobs.service';
import { DeviceGatewayService } from '../src/device-gateway/device-gateway.service';
import { PlatformUsersService } from '../src/platform/platform-users.service';
import { MessagingGatewayService } from '../src/messaging/messaging-gateway.service';

interface Session {
  id: string;
  accessToken: string;
  refreshCookie: string;
}

describe('Consultation platform vertical slice (e2e)', () => {
  let app: INestApplication;
  let northstar: Session;
  let summit: Session;
  let operator: Session;
  let viewer: Session;
  let platformOwner: Session;
  let phase2CallId: string;
  let jobs: JobsService;
  let fakeEmail: FakeEmailProvider;
  let fakeAsset: FakeAssetProvider;
  let platformSetupKey = '';
  let platformRecoveryCodes: string[] = [];

  const admin = {
    adminFirstName: 'Test',
    adminLastName: 'Admin',
    adminPassword: 'TestPassword123!',
  };

  beforeAll(async () => {
    fakeAsset = new FakeAssetProvider();
    const module = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ASSET_PROVIDER)
      .useValue(fakeAsset)
      .compile();
    app = module.createNestApplication({ rawBody: true });
    configureApp(app, { swagger: false });
    await app.init();
    jobs = app.get(JobsService);
    fakeEmail = app.get(FakeEmailProvider);
    const database = app.get(DataSource);
    await database.dropDatabase();
    await database.synchronize();
    await app.listen(0, '127.0.0.1');
    await app
      .get(DeviceGatewayService)
      .attach(app.getHttpServer() as import('node:http').Server);
    app
      .get(MessagingGatewayService)
      .attach(app.getHttpServer() as import('node:http').Server);

    await app.get(PlatformUsersService).bootstrapOwner();
    platformOwner = await platformLoginAndEnroll();

    await onboard('Northstar Test', 'northstar-test', 'admin@northstar.test');
    await onboard('Summit Test', 'summit-test', 'admin@summit.test');
    northstar = await login(
      'northstar-test',
      'admin@northstar.test',
      admin.adminPassword,
    );
    summit = await login(
      'summit-test',
      'admin@summit.test',
      admin.adminPassword,
    );

    await inviteAndActivate(
      northstar,
      'Field',
      'Operator',
      'operator@northstar.test',
      'Operator',
      'OperatorPassword123!',
    );
    const restoredOperator = await app.get(AuthService).login(
      {
        organizationSlug: 'northstar-test',
        email: 'operator@northstar.test',
        password: 'OperatorPassword123!',
      },
      { ip: 'messaging-reactivation', userAgent: 'e2e' },
    );
    operator = {
      id: restoredOperator.user.id,
      accessToken: restoredOperator.accessToken,
      refreshCookie: `refresh_token=${restoredOperator.refreshToken}`,
    };
  });

  afterAll(async () => {
    // Let fire-and-forget gateway message handlers finish their persistence
    // before Nest tears down the shared TypeORM connection.
    await new Promise((resolve) => setTimeout(resolve, 50));
    await app.close();
  });

  it('keeps platform and tenant audiences separate and removes public onboarding', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .send({
        name: 'Public tenant',
        slug: 'public-tenant',
        adminEmail: 'admin@public.test',
        ...admin,
      })
      .expect(404);
    await platformAuthenticated(platformOwner)
      .get('/api/v1/auth/me')
      .expect(401);
    await authenticated(northstar).get('/api/v1/platform/tenants').expect(401);
  });

  it('rotates refresh sessions and rejects replay of an old token', async () => {
    const first = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', northstar.refreshCookie)
      .expect(200);
    expect(first.body.accessToken).toEqual(expect.any(String));
    const rotatedCookie = (
      first.headers['set-cookie'] as unknown as string[]
    )[0].split(';')[0];

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', northstar.refreshCookie)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', rotatedCookie)
      .expect(401);
  });

  it('completes a tenant-scoped contact CRUD flow', async () => {
    const created = await authenticated(northstar)
      .post('/api/v1/contacts')
      .send({
        displayName: 'Morgan Field',
        email: 'morgan.field@example.test',
        phone: '+1 312 555 0199',
      })
      .expect(201);

    const listed = await authenticated(northstar)
      .get('/api/v1/contacts?page=1&pageSize=10&search=Morgan')
      .expect(200);
    expect(listed.body.data).toEqual([
      expect.objectContaining({
        id: created.body.id,
        displayName: 'Morgan Field',
      }),
    ]);

    await authenticated(northstar)
      .patch('/api/v1/contacts/' + created.body.id)
      .send({ displayName: 'Morgan Field Ops' })
      .expect(200)
      .expect((response) => {
        expect(response.body.displayName).toBe('Morgan Field Ops');
      });

    await authenticated(northstar)
      .delete('/api/v1/contacts/' + created.body.id)
      .expect(204);
  });

  it('returns not found for cross-tenant reads, updates, and deletes', async () => {
    const created = await authenticated(northstar)
      .post('/api/v1/contacts')
      .send({ displayName: 'Tenant Boundary Contact' })
      .expect(201);
    const path = '/api/v1/contacts/' + created.body.id;

    await authenticated(summit).get(path).expect(404);
    await authenticated(summit)
      .patch(path)
      .send({ displayName: 'Cross-tenant write' })
      .expect(404);
    await authenticated(summit).delete(path).expect(404);
  });

  it('enforces backend permissions even when a client calls an action directly', async () => {
    await inviteAndActivate(
      northstar,
      'View',
      'Only',
      'viewer@northstar.test',
      'Viewer',
      'ViewerPassword123!',
    );
    viewer = await login(
      'northstar-test',
      'viewer@northstar.test',
      'ViewerPassword123!',
    );

    await authenticated(viewer)
      .post('/api/v1/contacts')
      .send({ displayName: 'Forbidden contact' })
      .expect(403);
    await authenticated(viewer)
      .post('/api/v1/calls')
      .send({
        agenda: 'Permission boundary check',
        mode: 'video',
        recordingMode: 'off',
        consentAcknowledged: false,
        invitedUserIds: [northstar.id],
      })
      .expect(403);
  });

  it('persists tenant-scoped direct messaging with idempotency and cursor history', async () => {
    const [created, raced] = await Promise.all([
      authenticated(northstar)
        .post('/api/v1/messaging/conversations')
        .send({ type: 'direct', participantUserIds: [operator.id] })
        .expect(201),
      authenticated(northstar)
        .post('/api/v1/messaging/conversations')
        .send({ type: 'direct', participantUserIds: [operator.id] })
        .expect(201),
    ]);
    expect(raced.body.id).toBe(created.body.id);
    expect(created.body).toEqual(
      expect.objectContaining({
        type: 'direct',
        participants: expect.arrayContaining([
          expect.objectContaining({ id: northstar.id }),
          expect.objectContaining({ id: operator.id }),
        ]),
      }),
    );
    const duplicate = await authenticated(northstar)
      .post('/api/v1/messaging/conversations')
      .send({ type: 'direct', participantUserIds: [operator.id] })
      .expect(201);
    expect(duplicate.body.id).toBe(created.body.id);

    const conversationList = await authenticated(northstar)
      .get('/api/v1/messaging/conversations?limit=10')
      .expect(200);
    expect(conversationList.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: created.body.id, unreadCount: 0 }),
      ]),
    );

    await authenticated(summit)
      .get(`/api/v1/messaging/conversations/${created.body.id}`)
      .expect(404);

    const clientMessageId = randomUUID();
    const first = await authenticated(northstar)
      .post(`/api/v1/messaging/conversations/${created.body.id}/messages`)
      .send({ clientMessageId, body: 'Signal received at the staging bay.' })
      .expect(201);
    const replay = await authenticated(northstar)
      .post(`/api/v1/messaging/conversations/${created.body.id}/messages`)
      .send({ clientMessageId, body: 'Signal received at the staging bay.' })
      .expect(201);
    expect(replay.body.id).toBe(first.body.id);

    await authenticated(operator)
      .post(`/api/v1/messaging/conversations/${created.body.id}/messages`)
      .send({ clientMessageId: randomUUID(), body: 'Acknowledged.' })
      .expect(201);
    const newest = await authenticated(northstar)
      .post(`/api/v1/messaging/conversations/${created.body.id}/messages`)
      .send({ clientMessageId: randomUUID(), body: 'Proceed when ready.' })
      .expect(201);

    const pageOne = await authenticated(northstar)
      .get(
        `/api/v1/messaging/conversations/${created.body.id}/messages?limit=1`,
      )
      .expect(200);
    expect(pageOne.body.data).toHaveLength(1);
    expect(pageOne.body.data[0].id).toBe(newest.body.id);
    expect(pageOne.body.nextCursor).toEqual(expect.any(String));
    const pageTwo = await authenticated(northstar)
      .get(
        `/api/v1/messaging/conversations/${created.body.id}/messages?limit=1&cursor=${encodeURIComponent(pageOne.body.nextCursor)}`,
      )
      .expect(200);
    expect(pageTwo.body.data).toHaveLength(1);
    expect(pageTwo.body.data[0].id).not.toBe(pageOne.body.data[0].id);

    await authenticated(viewer)
      .post(`/api/v1/messaging/conversations/${created.body.id}/messages`)
      .send({ clientMessageId: randomUUID(), body: 'Read-only attempt' })
      .expect(403);
  });

  it('delivers messaging presence, typing, messages, and receipts over one-use WebSocket tickets', async () => {
    const direct = await authenticated(northstar)
      .post('/api/v1/messaging/conversations')
      .send({ type: 'direct', participantUserIds: [operator.id] })
      .expect(201);
    const northTicket = await authenticated(northstar)
      .post('/api/v1/messaging/gateway-ticket')
      .expect(201);
    const northSocket = await openMessagingGateway(northTicket.body.ticket);
    expect(northSocket.ready.type).toBe('connection.ready');
    await expectMessagingGatewayRejected(northTicket.body.ticket);

    const offlineClientMessageId = randomUUID();
    const offlineAcknowledgement = nextMessagingMessage(northSocket.socket);
    northSocket.socket.send(
      JSON.stringify({
        type: 'message.send',
        conversationId: direct.body.id,
        clientMessageId: offlineClientMessageId,
        body: 'Committed while the recipient is offline',
      }),
    );
    const offlineMessage = await offlineAcknowledgement;
    expect(offlineMessage).toEqual(
      expect.objectContaining({
        type: 'message.created',
        message: expect.objectContaining({
          clientMessageId: offlineClientMessageId,
        }),
      }),
    );
    const offlineHistory = await authenticated(operator)
      .get(
        `/api/v1/messaging/conversations/${direct.body.id}/messages?limit=10`,
      )
      .expect(200);
    expect(offlineHistory.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ clientMessageId: offlineClientMessageId }),
      ]),
    );

    const presence = nextMessagingMessage(northSocket.socket);
    const operatorTicket = await authenticated(operator)
      .post('/api/v1/messaging/gateway-ticket')
      .expect(201);
    const operatorSocket = await openMessagingGateway(
      operatorTicket.body.ticket,
    );
    expect(await presence).toEqual(
      expect.objectContaining({
        type: 'presence.changed',
        userId: operator.id,
        online: true,
      }),
    );

    const typing = nextMessagingMessage(northSocket.socket);
    operatorSocket.socket.send(
      JSON.stringify({
        type: 'typing.started',
        conversationId: direct.body.id,
      }),
    );
    expect(await typing).toEqual(
      expect.objectContaining({
        type: 'typing.started',
        conversationId: direct.body.id,
        userId: operator.id,
      }),
    );

    const delivered = nextMessagingMessage(operatorSocket.socket);
    const acknowledged = nextMessagingMessage(northSocket.socket);
    const clientMessageId = randomUUID();
    northSocket.socket.send(
      JSON.stringify({
        type: 'message.send',
        conversationId: direct.body.id,
        clientMessageId,
        body: 'WebSocket delivery check',
      }),
    );
    const sent = (await acknowledged) as {
      type: string;
      message: { id: string; clientMessageId: string };
    };
    expect(sent).toEqual(
      expect.objectContaining({
        type: 'message.created',
        conversationId: direct.body.id,
        message: expect.objectContaining({ clientMessageId }),
      }),
    );
    expect(await delivered).toEqual(
      expect.objectContaining({
        type: 'message.created',
        conversationId: direct.body.id,
        message: expect.objectContaining({ id: sent.message.id }),
      }),
    );

    const duplicateAcknowledgement = nextMessagingMessage(northSocket.socket);
    northSocket.socket.send(
      JSON.stringify({
        type: 'message.send',
        conversationId: direct.body.id,
        clientMessageId,
        body: 'WebSocket delivery check',
      }),
    );
    expect(await duplicateAcknowledgement).toEqual(
      expect.objectContaining({
        type: 'message.created',
        message: expect.objectContaining({ id: sent.message.id }),
      }),
    );

    const receipt = nextMessagingMessage(northSocket.socket);
    await authenticated(operator)
      .patch(`/api/v1/messaging/conversations/${direct.body.id}/read`)
      .send({ messageId: sent.message.id })
      .expect(200);
    expect(await receipt).toEqual(
      expect.objectContaining({
        type: 'message.receipt.updated',
        conversationId: direct.body.id,
        userId: operator.id,
      }),
    );

    const summitTicket = await authenticated(summit)
      .post('/api/v1/messaging/gateway-ticket')
      .expect(201);
    const summitSocket = await openMessagingGateway(summitTicket.body.ticket);
    const forbidden = nextMessagingMessage(summitSocket.socket);
    summitSocket.socket.send(
      JSON.stringify({
        type: 'typing.started',
        conversationId: direct.body.id,
      }),
    );
    expect(await forbidden).toEqual(
      expect.objectContaining({
        type: 'gateway.error',
        code: 'conversation_forbidden',
      }),
    );

    const invalidMessage = nextMessagingMessage(northSocket.socket);
    northSocket.socket.send(
      JSON.stringify({
        type: 'message.send',
        conversationId: direct.body.id,
        clientMessageId: 'not-a-uuid',
        body: '',
      }),
    );
    expect(await invalidMessage).toEqual(
      expect.objectContaining({
        type: 'message.rejected',
        clientMessageId: 'not-a-uuid',
        code: 'invalid_message',
        retryable: false,
      }),
    );

    const viewerTicket = await authenticated(viewer)
      .post('/api/v1/messaging/gateway-ticket')
      .expect(201);
    const viewerSocket = await openMessagingGateway(viewerTicket.body.ticket);
    const sendForbidden = nextMessagingMessage(viewerSocket.socket);
    viewerSocket.socket.send(
      JSON.stringify({
        type: 'message.send',
        conversationId: direct.body.id,
        clientMessageId: randomUUID(),
        body: 'Attempt over WebSocket',
      }),
    );
    expect(await sendForbidden).toEqual(
      expect.objectContaining({
        type: 'message.rejected',
        code: 'send_forbidden',
        retryable: false,
      }),
    );

    await closeGateway(operatorSocket.socket);
    const missed = await authenticated(northstar)
      .post(`/api/v1/messaging/conversations/${direct.body.id}/messages`)
      .send({ clientMessageId: randomUUID(), body: 'Recover after reconnect' })
      .expect(201);
    const reconnectTicket = await authenticated(operator)
      .post('/api/v1/messaging/gateway-ticket')
      .expect(201);
    const reconnected = await openMessagingGateway(reconnectTicket.body.ticket);
    const recovered = await authenticated(operator)
      .get(
        `/api/v1/messaging/conversations/${direct.body.id}/messages?limit=10`,
      )
      .expect(200);
    expect(recovered.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: missed.body.id })]),
    );

    await Promise.all([
      closeGateway(northSocket.socket),
      closeGateway(reconnected.socket),
      closeGateway(summitSocket.socket),
      closeGateway(viewerSocket.socket),
    ]);
  });

  it('disconnects messaging sessions when a user is disabled or an organization is suspended', async () => {
    const operatorTicket = await authenticated(operator)
      .post('/api/v1/messaging/gateway-ticket')
      .expect(201);
    const unusedOperatorTicket = await authenticated(operator)
      .post('/api/v1/messaging/gateway-ticket')
      .expect(201);
    const operatorSocket = await openMessagingGateway(
      operatorTicket.body.ticket,
    );
    const operatorClosed = new Promise<number>((resolve) => {
      operatorSocket.socket.once('close', (code) => resolve(code));
    });
    await authenticated(northstar)
      .patch(`/api/v1/users/${operator.id}`)
      .send({ status: 'disabled' })
      .expect(200);
    expect(await operatorClosed).toBe(4001);
    await expectMessagingGatewayRejected(unusedOperatorTicket.body.ticket);
    await authenticated(northstar)
      .patch(`/api/v1/users/${operator.id}`)
      .send({ status: 'active' })
      .expect(200);
    operator = await login(
      'northstar-test',
      'operator@northstar.test',
      'OperatorPassword123!',
    );

    const summitTicket = await authenticated(summit)
      .post('/api/v1/messaging/gateway-ticket')
      .expect(201);
    const summitSocket = await openMessagingGateway(summitTicket.body.ticket);
    const summitClosed = new Promise<number>((resolve) => {
      summitSocket.socket.once('close', (code) => resolve(code));
    });
    const tenants = await platformAuthenticated(platformOwner)
      .get('/api/v1/platform/tenants?page=1&pageSize=20&search=summit-test')
      .expect(200);
    const summitTenant = tenants.body.data.find(
      (tenant: { slug: string }) => tenant.slug === 'summit-test',
    );
    await platformAuthenticated(platformOwner)
      .post(`/api/v1/platform/tenants/${summitTenant.id}/suspend`)
      .expect(201);
    expect(await summitClosed).toBe(4001);
    await platformAuthenticated(platformOwner)
      .post(`/api/v1/platform/tenants/${summitTenant.id}/reactivate`)
      .expect(201);
    const restoredSummit = await app.get(AuthService).login(
      {
        organizationSlug: 'summit-test',
        email: 'admin@summit.test',
        password: admin.adminPassword,
      },
      { ip: 'messaging-tenant-reactivation', userAgent: 'e2e' },
    );
    summit = {
      id: restoredSummit.user.id,
      accessToken: restoredSummit.accessToken,
      refreshCookie: `refresh_token=${restoredSummit.refreshToken}`,
    };
  });

  it('returns permission-filtered tenant insights and content-free platform aggregates', async () => {
    const adminDashboard = await authenticated(northstar)
      .get('/api/v1/dashboard/summary?range=7d&timezone=America%2FChicago')
      .expect(200);
    expect(adminDashboard.body).toEqual(
      expect.objectContaining({
        range: expect.objectContaining({
          key: '7d',
          timezone: 'America/Chicago',
        }),
        sections: expect.objectContaining({
          consultations: expect.any(Object),
          devices: expect.any(Object),
          messaging: expect.any(Object),
          readiness: expect.any(Object),
          audit: expect.any(Array),
        }),
        definitions: expect.any(Array),
      }),
    );
    const viewerDashboard = await authenticated(viewer)
      .get('/api/v1/dashboard/summary?range=30d&timezone=UTC')
      .expect(200);
    expect(viewerDashboard.body.sections.audit).toBeUndefined();
    expect(viewerDashboard.body.sections.messaging).toEqual(expect.any(Object));

    const platformMetrics = await platformAuthenticated(platformOwner)
      .get('/api/v1/platform/metrics')
      .expect(200);
    expect(platformMetrics.body).toEqual(
      expect.objectContaining({
        adoption: expect.objectContaining({
          tenantUsers: expect.any(Number),
          devices: expect.any(Number),
          conversations: expect.any(Number),
          messages: expect.any(Number),
        }),
        trends: expect.objectContaining({ consultations: expect.any(Array) }),
      }),
    );
    expect(JSON.stringify(platformMetrics.body)).not.toContain(
      'WebSocket delivery check',
    );
    expect(platformMetrics.body).not.toHaveProperty('participants');
  });

  it('keeps the role registry compact and loads one permission ledger on demand', async () => {
    const roles = await authenticated(northstar)
      .get('/api/v1/roles')
      .expect(200);
    const operatorRole = roles.body.find(
      (role: { name: string }) => role.name === 'Operator',
    );
    expect(operatorRole).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        permissionCount: expect.any(Number),
      }),
    );
    expect(operatorRole).not.toHaveProperty('permissions');

    const detail = await authenticated(northstar)
      .get(`/api/v1/roles/${operatorRole.id}`)
      .expect(200);
    expect(detail.body.permissions).toHaveLength(operatorRole.permissionCount);
  });

  it('runs an invited call through verified participant events and screenshot finalization', async () => {
    const created = await authenticated(operator)
      .post('/api/v1/calls')
      .send({
        agenda: 'Inspect the north pump seal',
        mode: 'video',
        recordingMode: 'screenshots',
        consentAcknowledged: true,
        invitedUserIds: [northstar.id],
      })
      .expect(201);
    phase2CallId = created.body.call.id as string;
    expect(created.body.connection).toMatchObject({
      provider: 'fake',
      roomName: created.body.call.roomName,
      identity: `user:${operator.id}`,
    });
    expect(created.body.connection.expiresAt).toEqual(expect.any(String));

    const invitations = await authenticated(northstar)
      .get('/api/v1/calls/invitations')
      .expect(200);
    expect(invitations.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ callId: phase2CallId, status: 'invited' }),
      ]),
    );

    const joined = await authenticated(northstar)
      .post(`/api/v1/calls/${phase2CallId}/join`)
      .send({})
      .expect(201);
    expect(joined.body.connection.identity).toBe(`user:${northstar.id}`);

    const roomName = created.body.call.roomName as string;
    await webhook({
      eventId: 'event-host-joined',
      type: 'participant_joined',
      roomName,
      occurredAt: new Date().toISOString(),
      participant: {
        identity: `user:${operator.id}`,
        sid: 'PA_host_session',
      },
    }).expect(200);
    const remoteJoin = {
      eventId: 'event-remote-joined',
      type: 'participant_joined',
      roomName,
      occurredAt: new Date().toISOString(),
      participant: {
        identity: `user:${northstar.id}`,
        sid: 'PA_remote_session',
      },
    };
    await webhook(remoteJoin).expect(200);
    await webhook(remoteJoin)
      .expect(200)
      .expect((response) => expect(response.body.duplicate).toBe(true));

    const active = await authenticated(operator)
      .get(`/api/v1/calls/${phase2CallId}`)
      .expect(200);
    expect(active.body.status).toBe('active');
    expect(active.body.startedAt).toEqual(expect.any(String));

    const screenshot = await authenticated(operator)
      .post(`/api/v1/calls/${phase2CallId}/screenshots`)
      .send({})
      .expect(201);
    expect(screenshot.body.upload).toMatchObject({
      deliveryType: 'authenticated',
      resourceType: 'image',
    });
    const completion = {
      providerAssetId: 'cloudinary-immutable-screenshot-id',
      publicId: screenshot.body.upload.publicId,
      version: 7,
      signature: 'verified-test-signature',
      resourceType: 'image',
      deliveryType: 'authenticated',
      format: 'jpg',
      contentType: 'image/jpeg',
      bytes: 2048,
    };
    await authenticated(northstar)
      .post(
        `/api/v1/calls/${phase2CallId}/screenshots/${screenshot.body.asset.id}/complete`,
      )
      .send(completion)
      .expect(403);
    await authenticated(operator)
      .post(
        `/api/v1/calls/${phase2CallId}/screenshots/${screenshot.body.asset.id}/complete`,
      )
      .send(completion)
      .expect(201)
      .expect((response) => expect(response.body.status).toBe('ready'));
    await authenticated(operator)
      .post(
        `/api/v1/calls/${phase2CallId}/screenshots/${screenshot.body.asset.id}/complete`,
      )
      .send(completion)
      .expect(201);

    await authenticated(operator)
      .post(`/api/v1/calls/${phase2CallId}/end`)
      .send({})
      .expect(201)
      .expect((response) => expect(response.body.status).toBe('ended'));
    await authenticated(operator)
      .post(`/api/v1/calls/${phase2CallId}/end`)
      .send({})
      .expect(201);
  });

  it('queues independent agendas and switches without ending either call', async () => {
    await inviteAndActivate(
      northstar,
      'Queue',
      'Caller',
      'queue-caller@northstar.test',
      'Operator',
      'QueueCallerPassword123!',
    );
    const queueLogin = await app.get(AuthService).login(
      {
        organizationSlug: 'northstar-test',
        email: 'queue-caller@northstar.test',
        password: 'QueueCallerPassword123!',
      },
      { ip: 'queue-test', userAgent: 'e2e' },
    );
    const queueCaller: Session = {
      id: queueLogin.user.id,
      accessToken: queueLogin.accessToken,
      refreshCookie: '',
    };

    for (const agenda of [undefined, '   ', 42, 'a'.repeat(501)]) {
      await authenticated(operator)
        .post('/api/v1/calls')
        .send({
          agenda,
          mode: 'audio',
          recordingMode: 'off',
          consentAcknowledged: false,
          invitedUserIds: [northstar.id],
        })
        .expect(400);
    }

    const first = await authenticated(operator)
      .post('/api/v1/calls')
      .send({
        agenda: '  Diagnose hydraulic pressure loss  ',
        mode: 'video',
        recordingMode: 'off',
        consentAcknowledged: false,
        invitedUserIds: [northstar.id],
      })
      .expect(201);
    expect(first.body.call.agenda).toBe('Diagnose hydraulic pressure loss');
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await authenticated(queueCaller)
      .post('/api/v1/calls')
      .send({
        agenda: 'Confirm replacement bearing dimensions',
        mode: 'audio',
        recordingMode: 'off',
        consentAcknowledged: false,
        invitedUserIds: [northstar.id],
      })
      .expect(201);

    const queued = await authenticated(northstar)
      .get('/api/v1/calls/queue')
      .expect(200);
    expect(queued.body.serverTime).toEqual(expect.any(String));
    expect(queued.body.entries).toEqual([
      expect.objectContaining({
        callId: first.body.call.id,
        agenda: 'Diagnose hydraulic pressure loss',
        legacyAgenda: false,
        action: 'join',
        isCurrent: false,
        caller: expect.objectContaining({
          type: 'user',
          displayName: 'Field Operator',
        }),
      }),
      expect.objectContaining({
        callId: second.body.call.id,
        agenda: 'Confirm replacement bearing dimensions',
        action: 'join',
        caller: expect.objectContaining({
          type: 'user',
          displayName: 'Queue Caller',
        }),
      }),
    ]);
    await authenticated(summit)
      .get('/api/v1/calls/queue')
      .expect(200)
      .expect(({ body }) => expect(body.entries).toEqual([]));
    await authenticated(queueCaller)
      .get('/api/v1/calls/queue')
      .expect(200)
      .expect(({ body }) => expect(body.entries).toEqual([]));
    await authenticated(viewer).get('/api/v1/calls/queue').expect(403);

    const expiring = await authenticated(operator)
      .post('/api/v1/calls')
      .send({
        agenda: 'Time-sensitive alignment check',
        mode: 'video',
        recordingMode: 'off',
        consentAcknowledged: false,
        invitedUserIds: [northstar.id],
      })
      .expect(201);
    await app
      .get(DataSource)
      .getRepository(CallInvitation)
      .update(
        { callId: expiring.body.call.id, invitedUserId: northstar.id },
        { expiresAt: new Date(Date.now() - 1_000) },
      );
    await authenticated(northstar)
      .get('/api/v1/calls/queue')
      .expect(200)
      .expect(({ body }) => {
        expect(body.entries).toHaveLength(2);
        expect(
          body.entries.some(
            (entry: { callId: string }) =>
              entry.callId === expiring.body.call.id,
          ),
        ).toBe(false);
      });

    await authenticated(northstar)
      .post(`/api/v1/calls/${first.body.call.id}/join`)
      .expect(201);
    await authenticated(northstar)
      .get('/api/v1/calls/queue')
      .expect(200)
      .expect(({ body }) => {
        expect(
          body.entries.find(
            (entry: { callId: string }) => entry.callId === first.body.call.id,
          ),
        ).toMatchObject({ isCurrent: true, action: 'none' });
        expect(
          body.entries.find(
            (entry: { callId: string }) => entry.callId === second.body.call.id,
          ),
        ).toMatchObject({ isCurrent: false, action: 'switch' });
      });

    // The target is authorized before the current session is left, matching
    // the portal's failure-safe switching order.
    await authenticated(northstar)
      .post(`/api/v1/calls/${second.body.call.id}/join`)
      .expect(201);
    const concurrentLeaves = await Promise.all([
      authenticated(northstar)
        .post(`/api/v1/calls/${first.body.call.id}/leave`)
        .send({ switchToCallId: second.body.call.id }),
      authenticated(northstar)
        .post(`/api/v1/calls/${first.body.call.id}/leave`)
        .send({ switchToCallId: second.body.call.id }),
    ]);
    expect(concurrentLeaves.map((response) => response.status)).toEqual([
      201, 201,
    ]);
    await authenticated(operator)
      .get(`/api/v1/calls/${first.body.call.id}`)
      .expect(200)
      .expect(({ body }) => expect(body.status).toBe('active'));

    await authenticated(northstar)
      .get('/api/v1/calls/queue')
      .expect(200)
      .expect(({ body }) => {
        expect(
          body.entries.find(
            (entry: { callId: string }) => entry.callId === first.body.call.id,
          ),
        ).toMatchObject({ isCurrent: false, action: 'switch' });
        expect(
          body.entries.find(
            (entry: { callId: string }) => entry.callId === second.body.call.id,
          ),
        ).toMatchObject({ isCurrent: true, action: 'none' });
      });

    await authenticated(northstar)
      .post(`/api/v1/calls/${first.body.call.id}/join`)
      .expect(201);
    await authenticated(northstar)
      .post(`/api/v1/calls/${second.body.call.id}/leave`)
      .send({ switchToCallId: first.body.call.id })
      .expect(201);
    await authenticated(northstar)
      .get('/api/v1/calls/queue')
      .expect(200)
      .expect(({ body }) => {
        expect(
          body.entries.find(
            (entry: { callId: string }) => entry.callId === first.body.call.id,
          ),
        ).toMatchObject({ isCurrent: true, action: 'none' });
        expect(
          body.entries.find(
            (entry: { callId: string }) => entry.callId === second.body.call.id,
          ),
        ).toMatchObject({ isCurrent: false, action: 'switch' });
      });

    await authenticated(operator)
      .get('/api/v1/calls?page=1&pageSize=20&search=hydraulic')
      .expect(200)
      .expect(({ body }) =>
        expect(body.data).toEqual([
          expect.objectContaining({ id: first.body.call.id }),
        ]),
      );

    await authenticated(operator)
      .post(`/api/v1/calls/${first.body.call.id}/end`)
      .expect(201);
    await authenticated(queueCaller)
      .post(`/api/v1/calls/${second.body.call.id}/end`)
      .expect(201);
    await authenticated(northstar)
      .get('/api/v1/calls/queue')
      .expect(200)
      .expect(({ body }) => expect(body.entries).toEqual([]));
    await app
      .get(DataSource)
      .getRepository(Call)
      .update({ id: first.body.call.id }, { agenda: null });
    await authenticated(operator)
      .get(`/api/v1/calls/${first.body.call.id}`)
      .expect(200)
      .expect(({ body }) => expect(body.agenda).toBeNull());
  });

  it('pairs a headset, calls it, and completes wearer-granted control custody', async () => {
    const contact = await authenticated(operator)
      .post('/api/v1/contacts')
      .send({ displayName: 'Headset Wearer' })
      .expect(201);
    const device = await authenticated(operator)
      .post('/api/v1/devices')
      .send({
        contactId: contact.body.id,
        label: 'Navigator 500 · Test',
        type: 'realwear',
        identifier: 'RW-E2E-001',
      })
      .expect(201);
    const issued = await authenticated(operator)
      .post(`/api/v1/devices/${device.body.id}/provisioning-codes`)
      .send({})
      .expect(201);
    expect(issued.body.code).toMatch(/^\d{6}$/);

    const paired = await request(app.getHttpServer())
      .post('/api/v1/device-auth/pair')
      .send({
        organizationSlug: 'northstar-test',
        identifier: 'RW-E2E-001',
        code: issued.body.code,
        appVersion: '1.0.0-e2e',
        hardwareProfile: {
          manufacturer: 'RealWear',
          model: 'Navigator 500',
          platform: 'Android',
          platformVersion: '13',
          mobile: true,
          screen: { width: 854, height: 480, pixelRatio: 1.5 },
        },
      })
      .expect(201);
    expect(paired.body).toMatchObject({
      credential: expect.any(String),
      accessToken: expect.any(String),
    });
    await expect(
      app
        .get(DataSource)
        .getRepository(Device)
        .findOneByOrFail({ id: device.body.id }),
    ).resolves.toMatchObject({
      hardwareProfile: {
        manufacturer: 'RealWear',
        model: 'Navigator 500',
        capturedFrom: 'headset',
      },
      hardwareProfileCapturedAt: expect.any(Date),
    });
    await request(app.getHttpServer())
      .post('/api/v1/device-auth/pair')
      .send({
        organizationSlug: 'northstar-test',
        identifier: 'RW-E2E-001',
        code: issued.body.code,
      })
      .expect(409);
    await request(app.getHttpServer())
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${paired.body.accessToken}`)
      .expect(401);

    await app
      .get(DataSource)
      .getRepository(Device)
      .update(device.body.id, { status: DeviceStatus.Online });
    const ringPublisher = jest.spyOn(
      app.get(DeviceGatewayService),
      'publishDeviceEvent',
    );

    const created = await authenticated(operator)
      .post('/api/v1/calls')
      .send({
        agenda: 'Guide headset camera inspection',
        mode: 'video',
        recordingMode: 'screenshots',
        consentAcknowledged: true,
        invitedDeviceIds: [device.body.id],
      })
      .expect(201);
    expect(ringPublisher).toHaveBeenCalledWith(
      device.body.id,
      device.body.organizationId,
      'call.ring',
      expect.objectContaining({
        agenda: 'Guide headset camera inspection',
        callerName: 'Field Operator',
        mode: 'video',
        recordingMode: 'screenshots',
      }),
    );
    ringPublisher.mockRestore();
    const callId = created.body.call.id as string;
    await deviceAuthenticated(paired.body.accessToken)
      .post(`/api/v1/device/calls/${callId}/invitations/respond`)
      .send({ response: 'accept' })
      .expect(201);
    const joined = await deviceAuthenticated(paired.body.accessToken)
      .post(`/api/v1/device/calls/${callId}/join`)
      .send({})
      .expect(201);
    expect(joined.body.connection.identity).toBe(`device:${device.body.id}`);

    const participants = await authenticated(operator)
      .get(`/api/v1/calls/${callId}/participants`)
      .expect(200);
    expect(participants.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          participantType: 'device',
          deviceId: device.body.id,
          contactId: contact.body.id,
        }),
      ]),
    );
    const requested = await authenticated(operator)
      .post(`/api/v1/calls/${callId}/control-grants`)
      .send({ deviceId: device.body.id, actions: ['zoom', 'torch', 'capture'] })
      .expect(201);
    await deviceAuthenticated(paired.body.accessToken)
      .post(`/api/v1/device/control-grants/${requested.body.id}/grant`)
      .send({ actions: ['zoom', 'torch', 'capture'] })
      .expect(201)
      .expect((response) => expect(response.body.status).toBe('granted'));
    const instruction = await authenticated(operator)
      .post(
        `/api/v1/calls/${callId}/control-grants/${requested.body.id}/actions`,
      )
      .send({ action: 'zoom', args: { level: 2.5 } })
      .expect(201);
    expect(instruction.body).toEqual({
      v: 1,
      grantId: requested.body.id,
      seq: 1,
      action: 'zoom',
      args: { level: 2.5 },
    });
    await deviceAuthenticated(paired.body.accessToken)
      .post(
        `/api/v1/device/control-grants/${requested.body.id}/actions/confirm`,
      )
      .send({
        seq: 1,
        action: 'zoom',
        args: { level: 2.5 },
        result: { level: 2.5 },
      })
      .expect(201)
      .expect((response) => expect(response.body.status).toBe('active'));
    await deviceAuthenticated(paired.body.accessToken)
      .post(
        `/api/v1/device/control-grants/${requested.body.id}/actions/confirm`,
      )
      .send({ seq: 1, action: 'zoom', args: { level: 2.5 } })
      .expect(409);
    await deviceAuthenticated(paired.body.accessToken)
      .post(`/api/v1/device/control-grants/${requested.body.id}/revoke`)
      .send({})
      .expect(201)
      .expect((response) => expect(response.body.status).toBe('revoked'));

    const lapsed = await authenticated(operator)
      .post(`/api/v1/calls/${callId}/control-grants`)
      .send({ deviceId: device.body.id, actions: ['zoom'] })
      .expect(201);
    await deviceAuthenticated(paired.body.accessToken)
      .post(`/api/v1/device/control-grants/${lapsed.body.id}/grant`)
      .send({ actions: ['zoom'] })
      .expect(201);
    const database = app.get(DataSource);
    await database.getRepository(ControlGrant).update(lapsed.body.id, {
      expiresAt: new Date(Date.now() - 1_000),
    });
    await database.getRepository(Device).update(device.body.id, {
      status: DeviceStatus.Online,
    });
    await database.getRepository(DeviceSession).save({
      organizationId: device.body.organizationId,
      deviceId: device.body.id,
      gatewaySessionId: `e2e-stale-${device.body.id}`,
      connectedAt: new Date(Date.now() - 120_000),
      lastHeartbeatAt: new Date(Date.now() - 120_000),
      disconnectedAt: null,
      appVersion: '1.0.0-e2e',
    });
    const presence = await jobs.processDevicePresence();
    expect(presence).toMatchObject({
      staleSessions: 1,
      devicesMarkedOffline: 1,
    });
    await authenticated(operator)
      .get(`/api/v1/calls/${callId}/control-grants`)
      .expect(200)
      .expect((response) =>
        expect(response.body).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ id: lapsed.body.id, status: 'lapsed' }),
          ]),
        ),
      );
    expect(
      await database.getRepository(Device).findOneByOrFail({
        id: device.body.id,
      }),
    ).toMatchObject({ status: DeviceStatus.Offline });

    const outbound = await deviceAuthenticated(paired.body.accessToken)
      .post('/api/v1/device/calls')
      .send({
        agenda: 'Inspect conveyor drive alignment',
        mode: 'video',
        invitedUserIds: [northstar.id],
      })
      .expect(201);
    expect(outbound.body.call.agenda).toBe('Inspect conveyor drive alignment');
    await authenticated(northstar)
      .get('/api/v1/calls/queue')
      .expect(200)
      .expect(({ body }) =>
        expect(body.entries).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              callId: outbound.body.call.id,
              agenda: 'Inspect conveyor drive alignment',
              caller: expect.objectContaining({
                type: 'device',
                displayName: 'Headset Wearer',
                endpointLabel: 'Navigator 500 · Test',
              }),
            }),
          ]),
        ),
      );
    await authenticated(northstar)
      .post(`/api/v1/calls/${outbound.body.call.id}/invitations/me/respond`)
      .send({ response: 'decline' })
      .expect(201);
    await authenticated(operator)
      .post(`/api/v1/devices/${device.body.id}/unpair`)
      .send({})
      .expect(204);
    await deviceAuthenticated(paired.body.accessToken)
      .get('/api/v1/device/calls/invitations')
      .expect(401);
  });

  it('resolves people to actionable routes without phantom contact invitations', async () => {
    const contact = await authenticated(operator)
      .post('/api/v1/contacts')
      .send({ displayName: 'Person First Wearer' })
      .expect(201);
    const device = await authenticated(operator)
      .post('/api/v1/devices')
      .send({
        contactId: contact.body.id,
        label: 'Person First RW',
        type: 'realwear',
        identifier: 'RW-PERSON-FIRST-001',
      })
      .expect(201);

    await authenticated(operator)
      .get('/api/v1/calls/targets?search=Person%20First')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual([
          expect.objectContaining({
            key: `contact:${contact.body.id}`,
            selectable: false,
            availability: 'unavailable',
            routes: [],
          }),
        ]);
        expect(JSON.stringify(body)).not.toMatch(
          /credentialHash|accessToken|provisioning/i,
        );
      });

    await authenticated(operator)
      .post('/api/v1/calls/preview')
      .send({
        agenda: 'Resolve a person-first route',
        mode: 'video',
        recordingMode: 'off',
        consentAcknowledged: false,
        targets: [{ key: `contact:${contact.body.id}` }],
      })
      .expect(400);

    const issued = await authenticated(operator)
      .post(`/api/v1/devices/${device.body.id}/provisioning-codes`)
      .send({})
      .expect(201);
    const paired = await request(app.getHttpServer())
      .post('/api/v1/device-auth/pair')
      .send({
        organizationSlug: 'northstar-test',
        identifier: 'RW-PERSON-FIRST-001',
        code: issued.body.code,
      })
      .expect(201);

    await authenticated(operator)
      .get('/api/v1/calls/targets?search=Person%20First')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual([
          expect.objectContaining({
            key: `contact:${contact.body.id}`,
            selectable: true,
            availability: 'offline',
            routes: [
              expect.objectContaining({
                type: 'device',
                id: device.body.id,
                availability: 'offline',
              }),
            ],
          }),
        ]);
      });

    const preview = await authenticated(operator)
      .post('/api/v1/calls/preview')
      .send({
        agenda: 'Resolve a person-first route',
        mode: 'video',
        recordingMode: 'off',
        consentAcknowledged: false,
        targets: [{ key: `contact:${contact.body.id}` }],
      })
      .expect(201);
    expect(preview.body).toMatchObject({
      logicalInviteeCount: 1,
      deliveryCount: 1,
      invitees: [
        {
          identityKey: `contact:${contact.body.id}`,
          displayName: 'Person First Wearer',
          routes: [expect.objectContaining({ id: device.body.id })],
        },
      ],
    });

    const created = await authenticated(operator)
      .post('/api/v1/calls')
      .send({
        agenda: 'Resolve a person-first route',
        mode: 'video',
        recordingMode: 'off',
        consentAcknowledged: false,
        targets: [{ key: `contact:${contact.body.id}` }],
      })
      .expect(201);
    const callId = created.body.call.id as string;
    const database = app.get(DataSource);
    const invitees = await database.getRepository(CallInvitee).find({
      where: { callId },
    });
    const deliveries = await database.getRepository(CallInvitation).find({
      where: { callId },
    });
    expect(invitees).toHaveLength(1);
    expect(invitees[0]).toMatchObject({
      identityKey: `contact:${contact.body.id}`,
      contactId: contact.body.id,
      status: 'invited',
    });
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]).toMatchObject({
      inviteeId: invitees[0].id,
      invitedUserId: null,
      invitedDeviceId: device.body.id,
      invitedContactId: null,
    });

    await authenticated(operator)
      .get(`/api/v1/calls/${callId}`)
      .expect(200)
      .expect(({ body }) =>
        expect(body.joinability).toEqual({
          canJoin: true,
          action: 'join',
          role: 'host',
        }),
      );
    await authenticated(northstar)
      .get(`/api/v1/calls/${callId}`)
      .expect(200)
      .expect(({ body }) =>
        expect(body.joinability).toEqual({
          canJoin: false,
          action: 'none',
          role: null,
        }),
      );
    await authenticated(northstar)
      .post(`/api/v1/calls/${callId}/join`)
      .expect(403);

    await deviceAuthenticated(paired.body.accessToken)
      .post(`/api/v1/device/calls/${callId}/invitations/respond`)
      .send({ response: 'accept' })
      .expect(201);
    await deviceAuthenticated(paired.body.accessToken)
      .post(`/api/v1/device/calls/${callId}/join`)
      .expect(201);
    expect(
      await database.getRepository(CallInvitee).findOneByOrFail({
        id: invitees[0].id,
      }),
    ).toMatchObject({ status: 'joined' });

    await authenticated(operator)
      .patch(`/api/v1/contacts/${contact.body.id}`)
      .send({ displayName: 'Renamed After Consultation' })
      .expect(200);
    await authenticated(operator)
      .patch(`/api/v1/devices/${device.body.id}`)
      .send({ label: 'Renamed Endpoint' })
      .expect(200);
    await authenticated(operator)
      .get(`/api/v1/calls/${callId}/participants`)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              deviceId: device.body.id,
              displayName: 'Person First Wearer',
              endpointLabel: 'Person First RW',
            }),
          ]),
        ),
      );

    await authenticated(operator)
      .post(`/api/v1/devices/${device.body.id}/unpair`)
      .expect(204);
    await authenticated(operator)
      .delete(`/api/v1/contacts/${contact.body.id}`)
      .expect(409);
  });

  it('derives readiness from callable credentials instead of registered device counts', async () => {
    const contact = await authenticated(summit)
      .post('/api/v1/contacts')
      .send({
        displayName: 'Summit Readiness Wearer',
        linkedUserId: summit.id,
      })
      .expect(201);
    const device = await authenticated(summit)
      .post('/api/v1/devices')
      .send({
        contactId: contact.body.id,
        label: 'Summit Readiness Device',
        type: 'realwear',
        identifier: 'RW-SUMMIT-READINESS-001',
      })
      .expect(201);
    await authenticated(summit)
      .get('/api/v1/organizations/current/readiness')
      .expect(200)
      .expect(({ body }) =>
        expect(body.stages).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              key: 'devices',
              complete: false,
              evidence: expect.stringContaining('0 callable targets'),
            }),
          ]),
        ),
      );

    const issued = await authenticated(summit)
      .post(`/api/v1/devices/${device.body.id}/provisioning-codes`)
      .send({})
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/device-auth/pair')
      .send({
        organizationSlug: 'summit-test',
        identifier: 'RW-SUMMIT-READINESS-001',
        code: issued.body.code,
      })
      .expect(201);
    await authenticated(summit)
      .get('/api/v1/organizations/current/readiness')
      .expect(200)
      .expect(({ body }) =>
        expect(body.stages).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ key: 'devices', complete: true }),
          ]),
        ),
      );
    await authenticated(summit)
      .post(`/api/v1/devices/${device.body.id}/unpair`)
      .expect(204);
    await authenticated(summit)
      .get('/api/v1/calls/targets?search=Summit%20Readiness')
      .expect(200)
      .expect(({ body }) =>
        expect(body[0]).toMatchObject({ selectable: false, routes: [] }),
      );
  });

  it('filters only the exact host route from linked people and devices', async () => {
    await authenticated(operator)
      .post('/api/v1/contacts')
      .send({
        displayName: 'Cross Tenant Link',
        linkedUserId: summit.id,
      })
      .expect(404);

    const linked = await authenticated(operator)
      .post('/api/v1/contacts')
      .send({
        displayName: 'Northstar Account Contact',
        email: 'admin@northstar.test',
        linkedUserId: northstar.id,
      })
      .expect(201);
    await authenticated(operator)
      .post('/api/v1/contacts')
      .send({ displayName: 'Duplicate Link', linkedUserId: northstar.id })
      .expect(409);

    await authenticated(operator)
      .get('/api/v1/calls/targets?search=Northstar%20Account')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toHaveLength(1);
        expect(body[0]).toMatchObject({
          key: `contact:${linked.body.id}`,
          selectable: true,
          routes: [expect.objectContaining({ type: 'user', id: northstar.id })],
        });
      });

    const preview = await authenticated(operator)
      .post('/api/v1/calls/preview')
      .send({
        agenda: 'Confirm linked identity routing',
        mode: 'audio',
        recordingMode: 'off',
        consentAcknowledged: false,
        targets: [
          { key: `contact:${linked.body.id}` },
          { key: `user:${northstar.id}` },
        ],
      })
      .expect(201);
    expect(preview.body).toMatchObject({
      logicalInviteeCount: 1,
      deliveryCount: 1,
    });

    await authenticated(northstar)
      .get('/api/v1/calls/targets?search=Northstar%20Account')
      .expect(200)
      .expect(({ body }) =>
        expect(body[0]).toMatchObject({
          key: `contact:${linked.body.id}`,
          selectable: false,
          unavailableReason: 'No other callable endpoint',
          routes: [],
        }),
      );

    await authenticated(northstar)
      .post('/api/v1/calls/preview')
      .send({
        agenda: 'Reject self consultation',
        mode: 'audio',
        recordingMode: 'off',
        consentAcknowledged: false,
        targets: [{ key: `contact:${linked.body.id}` }],
      })
      .expect(400);

    const group = await authenticated(operator)
      .post('/api/v1/contact-groups')
      .send({ name: 'Northstar Same Person Routes' })
      .expect(201);
    await authenticated(operator)
      .put(`/api/v1/contact-groups/${group.body.id}/members`)
      .send({ contactIds: [linked.body.id] })
      .expect(200);
    await authenticated(northstar)
      .get('/api/v1/calls/targets?search=Same%20Person%20Routes')
      .expect(200)
      .expect(({ body }) =>
        expect(body[0]).toMatchObject({
          key: `group:${group.body.id}`,
          selectable: false,
          reachableMemberCount: 0,
          unavailableReason: 'No other callable endpoint',
        }),
      );
    await authenticated(northstar)
      .post('/api/v1/calls/preview')
      .send({
        agenda: 'Reject a group containing only the host route',
        mode: 'audio',
        recordingMode: 'off',
        consentAcknowledged: false,
        targets: [{ key: `group:${group.body.id}` }],
      })
      .expect(400)
      .expect(({ body }) =>
        expect(body.error.message).toContain('no other callable endpoint'),
      );

    const devices = [] as Array<{
      id: string;
      accessToken: string;
      label: string;
    }>;
    for (const [label, identifier] of [
      ['Northstar Linked Navigator', 'RW-NORTHSTAR-LINKED-001'],
      ['Northstar Linked Tablet', 'WEB-NORTHSTAR-LINKED-002'],
    ] as const) {
      const device = await authenticated(operator)
        .post('/api/v1/devices')
        .send({
          contactId: linked.body.id,
          label,
          type: identifier.startsWith('RW-') ? 'realwear' : 'web',
          identifier,
        })
        .expect(201);
      const code = await authenticated(operator)
        .post(`/api/v1/devices/${device.body.id}/provisioning-codes`)
        .send({})
        .expect(201);
      const paired = await request(app.getHttpServer())
        .post('/api/v1/device-auth/pair')
        .send({
          organizationSlug: 'northstar-test',
          identifier,
          code: code.body.code,
        })
        .expect(201);
      devices.push({
        id: device.body.id,
        accessToken: paired.body.accessToken,
        label,
      });
    }

    const targets = await authenticated(northstar)
      .get(
        '/api/v1/calls/targets?search=Northstar%20Account&includeDevices=true',
      )
      .expect(200);
    const personTarget = targets.body.find(
      (target: { key: string }) => target.key === `contact:${linked.body.id}`,
    );
    expect(personTarget).toMatchObject({
      selectable: true,
      detail: '2 other routes · offline or portal',
      routes: expect.arrayContaining([
        expect.objectContaining({ type: 'device', id: devices[0].id }),
        expect.objectContaining({ type: 'device', id: devices[1].id }),
      ]),
    });
    expect(
      personTarget.routes.some(
        (route: { type: string; id: string }) =>
          route.type === 'user' && route.id === northstar.id,
      ),
    ).toBe(false);
    for (const device of devices) {
      expect(
        targets.body.find(
          (target: { key: string }) => target.key === `device:${device.id}`,
        ),
      ).toMatchObject({ selectable: true, unavailableReason: null });
    }

    await authenticated(northstar)
      .post('/api/v1/calls/preview')
      .send({
        agenda: 'Reject a client-supplied host route',
        mode: 'audio',
        recordingMode: 'off',
        consentAcknowledged: false,
        targets: [
          {
            key: `contact:${linked.body.id}`,
            routeIds: [northstar.id],
          },
        ],
      })
      .expect(400)
      .expect(({ body }) =>
        expect(body.error.message).toContain('no selected callable endpoint'),
      );

    await authenticated(northstar)
      .get('/api/v1/calls/targets?search=Same%20Person%20Routes')
      .expect(200)
      .expect(({ body }) =>
        expect(body[0]).toMatchObject({
          key: `group:${group.body.id}`,
          selectable: true,
          reachableMemberCount: 1,
        }),
      );
    await authenticated(northstar)
      .post('/api/v1/calls/preview')
      .send({
        agenda: 'Resolve group routes without the host account',
        mode: 'audio',
        recordingMode: 'off',
        consentAcknowledged: false,
        targets: [{ key: `group:${group.body.id}` }],
      })
      .expect(201)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          logicalInviteeCount: 1,
          deliveryCount: 2,
        });
        expect(body.invitees[0].routes).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ id: devices[0].id, type: 'device' }),
            expect.objectContaining({ id: devices[1].id, type: 'device' }),
          ]),
        );
      });

    const portalCall = await authenticated(northstar)
      .post('/api/v1/calls')
      .send({
        agenda: 'Call a separately authenticated assigned device',
        mode: 'audio',
        recordingMode: 'off',
        consentAcknowledged: false,
        targets: [{ key: `device:${devices[0].id}` }],
      })
      .expect(201);
    expect(portalCall.body.call.initiatedByUserId).toBe(northstar.id);
    const database = app.get(DataSource);
    expect(
      await database.getRepository(CallInvitation).find({
        where: { callId: portalCall.body.call.id },
      }),
    ).toEqual([
      expect.objectContaining({
        invitedUserId: null,
        invitedDeviceId: devices[0].id,
      }),
    ]);
    await deviceAuthenticated(devices[0].accessToken)
      .get('/api/v1/device/calls/invitations')
      .expect(200)
      .expect(({ body }) =>
        expect(body).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ callId: portalCall.body.call.id }),
          ]),
        ),
      );
    await authenticated(northstar)
      .post(`/api/v1/calls/${portalCall.body.call.id}/end`)
      .expect(201);

    await deviceAuthenticated(devices[0].accessToken)
      .post('/api/v1/device/calls')
      .send({
        agenda: 'Reject the exact initiating device',
        mode: 'audio',
        targets: [{ key: `device:${devices[0].id}` }],
      })
      .expect(400);
    const deviceCall = await deviceAuthenticated(devices[0].accessToken)
      .post('/api/v1/device/calls')
      .send({
        agenda: 'Reach the other routes assigned to this person',
        mode: 'audio',
        targets: [{ key: `contact:${linked.body.id}` }],
      })
      .expect(201);
    const deviceDeliveries = await database
      .getRepository(CallInvitation)
      .find({ where: { callId: deviceCall.body.call.id } });
    expect(deviceDeliveries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          invitedUserId: northstar.id,
          invitedDeviceId: null,
        }),
        expect.objectContaining({
          invitedUserId: null,
          invitedDeviceId: devices[1].id,
        }),
      ]),
    );
    expect(
      deviceDeliveries.some(
        (delivery) => delivery.invitedDeviceId === devices[0].id,
      ),
    ).toBe(false);
    expect(
      await database.getRepository(CallInvitee).count({
        where: { callId: deviceCall.body.call.id },
      }),
    ).toBe(1);
    await deviceAuthenticated(devices[0].accessToken)
      .post(`/api/v1/device/calls/${deviceCall.body.call.id}/leave`)
      .expect(201);

    for (const device of devices) {
      await authenticated(operator)
        .delete(`/api/v1/devices/${device.id}`)
        .expect(204);
    }

    await authenticated(operator)
      .delete(`/api/v1/contacts/${linked.body.id}`)
      .expect(204);
  });

  it('shows invited and disabled workspace users as unavailable targets', async () => {
    const roles = await authenticated(northstar)
      .get('/api/v1/roles')
      .expect(200);
    const operatorRole = roles.body.find(
      (role: { name: string }) => role.name === 'Operator',
    );
    const invited = await authenticated(northstar)
      .post('/api/v1/users')
      .send({
        firstName: 'Pending',
        lastName: 'Target',
        email: 'pending-target@northstar.test',
        roleIds: [operatorRole.id],
      })
      .expect(201);
    await authenticated(operator)
      .get('/api/v1/calls/targets?search=Pending%20Target')
      .expect(200)
      .expect(({ body }) =>
        expect(body[0]).toMatchObject({
          key: `user:${invited.body.id}`,
          selectable: false,
          unavailableReason: 'User is invited',
        }),
      );
    await authenticated(northstar)
      .patch(`/api/v1/users/${invited.body.id}`)
      .send({ status: 'disabled' })
      .expect(200);
    await authenticated(operator)
      .get('/api/v1/calls/targets?search=Pending%20Target')
      .expect(200)
      .expect(({ body }) =>
        expect(body[0]).toMatchObject({
          selectable: false,
          unavailableReason: 'User is disabled',
        }),
      );
  });

  it('deduplicates group expansion and closes sibling delivery routes when one accepts', async () => {
    const contact = await authenticated(operator)
      .post('/api/v1/contacts')
      .send({
        displayName: 'Multi Route Person',
        email: 'admin@northstar.test',
        linkedUserId: northstar.id,
      })
      .expect(201);
    const unreachable = await authenticated(operator)
      .post('/api/v1/contacts')
      .send({ displayName: 'Unavailable Group Member' })
      .expect(201);
    const device = await authenticated(operator)
      .post('/api/v1/devices')
      .send({
        contactId: contact.body.id,
        label: 'Multi Route Navigator',
        type: 'realwear',
        identifier: 'RW-MULTI-ROUTE-001',
      })
      .expect(201);
    const code = await authenticated(operator)
      .post(`/api/v1/devices/${device.body.id}/provisioning-codes`)
      .send({})
      .expect(201);
    const paired = await request(app.getHttpServer())
      .post('/api/v1/device-auth/pair')
      .send({
        organizationSlug: 'northstar-test',
        identifier: 'RW-MULTI-ROUTE-001',
        code: code.body.code,
      })
      .expect(201);
    const group = await authenticated(operator)
      .post('/api/v1/contact-groups')
      .send({ name: 'Mixed Readiness Crew' })
      .expect(201);
    await authenticated(operator)
      .put(`/api/v1/contact-groups/${group.body.id}/members`)
      .send({ contactIds: [contact.body.id, unreachable.body.id] })
      .expect(200);

    await authenticated(summit)
      .get('/api/v1/calls/targets?search=Multi%20Route')
      .expect(200)
      .expect(({ body }) => expect(body).toEqual([]));
    for (const key of [
      `contact:${contact.body.id}`,
      `device:${device.body.id}`,
      `group:${group.body.id}`,
    ]) {
      await authenticated(summit)
        .post('/api/v1/calls/preview')
        .send({
          agenda: 'Reject cross-tenant target',
          mode: 'audio',
          recordingMode: 'off',
          consentAcknowledged: false,
          targets: [{ key }],
        })
        .expect(400);
    }

    const preview = await authenticated(operator)
      .post('/api/v1/calls/preview')
      .send({
        agenda: 'Review mixed readiness crew',
        mode: 'audio',
        recordingMode: 'off',
        consentAcknowledged: false,
        targets: [
          { key: `contact:${contact.body.id}` },
          { key: `group:${group.body.id}` },
          { key: `user:${northstar.id}` },
        ],
      })
      .expect(201);
    expect(preview.body).toMatchObject({
      logicalInviteeCount: 1,
      deliveryCount: 2,
      warnings: [expect.stringContaining('Unavailable Group Member')],
    });

    const created = await authenticated(operator)
      .post('/api/v1/calls')
      .send({
        agenda: 'Review mixed readiness crew',
        mode: 'audio',
        recordingMode: 'off',
        consentAcknowledged: false,
        targets: [{ key: `group:${group.body.id}` }],
      })
      .expect(201);
    const callId = created.body.call.id as string;
    const database = app.get(DataSource);
    const invitee = await database.getRepository(CallInvitee).findOneByOrFail({
      callId,
      contactId: contact.body.id,
    });
    expect(invitee.displayNameSnapshot).toBe('Multi Route Person');
    expect(
      await database.getRepository(CallInvitation).count({ where: { callId } }),
    ).toBe(2);
    await authenticated(operator)
      .put(`/api/v1/contact-groups/${group.body.id}/members`)
      .send({ contactIds: [unreachable.body.id] })
      .expect(200);
    await authenticated(operator)
      .get('/api/v1/calls/targets?search=Mixed%20Readiness')
      .expect(200)
      .expect(({ body }) =>
        expect(body[0]).toMatchObject({
          key: `group:${group.body.id}`,
          selectable: false,
          reachableMemberCount: 0,
        }),
      );
    expect(
      await database.getRepository(CallInvitee).count({ where: { callId } }),
    ).toBe(1);
    expect(
      await database.getRepository(CallInvitation).count({ where: { callId } }),
    ).toBe(2);
    await authenticated(northstar)
      .get(`/api/v1/calls/${callId}`)
      .expect(200)
      .expect(({ body }) =>
        expect(body.joinability).toEqual({
          canJoin: true,
          action: 'join',
          role: 'participant',
        }),
      );

    await deviceAuthenticated(paired.body.accessToken)
      .post(`/api/v1/device/calls/${callId}/invitations/respond`)
      .send({ response: 'accept' })
      .expect(201);
    const deliveries = await database.getRepository(CallInvitation).find({
      where: { callId },
    });
    expect(
      deliveries.find(
        (delivery) => delivery.invitedDeviceId === device.body.id,
      ),
    ).toMatchObject({ status: 'accepted' });
    expect(
      deliveries.find((delivery) => delivery.invitedUserId === northstar.id),
    ).toMatchObject({ status: 'superseded' });
    await authenticated(northstar)
      .post(`/api/v1/calls/${callId}/join`)
      .expect(409);
    await authenticated(northstar)
      .get(`/api/v1/calls/${callId}`)
      .expect(200)
      .expect(({ body }) => expect(body.joinability.canJoin).toBe(false));
    await deviceAuthenticated(paired.body.accessToken)
      .post(`/api/v1/device/calls/${callId}/join`)
      .expect(201);
    await authenticated(operator)
      .get(`/api/v1/calls/${callId}`)
      .expect(200)
      .expect(({ body }) =>
        expect(body.joinability).toEqual({
          canJoin: true,
          action: 'rejoin',
          role: 'host',
        }),
      );
    expect(
      await database
        .getRepository(CallInvitee)
        .findOneByOrFail({ id: invitee.id }),
    ).toMatchObject({ status: 'joined' });
    await authenticated(operator)
      .post(`/api/v1/calls/${callId}/end`)
      .expect(201);
    await authenticated(operator)
      .get(`/api/v1/calls/${callId}`)
      .expect(200)
      .expect(({ body }) => expect(body.joinability.canJoin).toBe(false));
    expect(
      await database.getRepository(CallInvitation).findOneByOrFail({
        callId,
        invitedDeviceId: device.body.id,
      }),
    ).toMatchObject({ status: 'accepted' });

    const declinePolicyCall = await authenticated(operator)
      .post('/api/v1/calls')
      .send({
        agenda: 'Confirm alternate delivery route',
        mode: 'audio',
        recordingMode: 'off',
        consentAcknowledged: false,
        targets: [{ key: `contact:${contact.body.id}` }],
      })
      .expect(201);
    const declineCallId = declinePolicyCall.body.call.id as string;
    await authenticated(northstar)
      .post(`/api/v1/calls/${declineCallId}/invitations/me/respond`)
      .send({ response: 'decline' })
      .expect(201);
    expect(
      await database.getRepository(CallInvitee).findOneByOrFail({
        callId: declineCallId,
      }),
    ).toMatchObject({ status: 'invited' });
    expect(
      await database.getRepository(CallInvitation).findOneByOrFail({
        callId: declineCallId,
        invitedDeviceId: device.body.id,
      }),
    ).toMatchObject({ status: 'invited' });
    await authenticated(operator)
      .post(`/api/v1/calls/${declineCallId}/end`)
      .expect(201);
    expect(
      await database.getRepository(CallInvitee).findOneByOrFail({
        callId: declineCallId,
      }),
    ).toMatchObject({ status: 'cancelled' });
    expect(
      await database.getRepository(CallInvitation).findOneByOrFail({
        callId: declineCallId,
        invitedDeviceId: device.body.id,
      }),
    ).toMatchObject({ status: 'cancelled' });

    const expiringCall = await authenticated(operator)
      .post('/api/v1/calls')
      .send({
        agenda: 'Invitation expiry check',
        mode: 'audio',
        recordingMode: 'off',
        consentAcknowledged: false,
        targets: [{ key: `user:${northstar.id}` }],
      })
      .expect(201);
    const expiringCallId = expiringCall.body.call.id as string;
    const expiredAt = new Date(Date.now() - 1_000);
    await database
      .getRepository(CallInvitation)
      .update({ callId: expiringCallId }, { expiresAt: expiredAt });
    await database
      .getRepository(CallInvitee)
      .update({ callId: expiringCallId }, { expiresAt: expiredAt });
    await authenticated(northstar).get('/api/v1/calls/invitations').expect(200);
    await authenticated(northstar).get('/api/v1/calls/invitations').expect(200);
    await authenticated(operator)
      .get(`/api/v1/calls/${expiringCallId}`)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          status: 'failed',
          endReason: 'no_invitees_remaining',
          joinability: { canJoin: false },
        }),
      );
    expect(
      await database.getRepository(CallInvitee).findOneByOrFail({
        callId: expiringCallId,
      }),
    ).toMatchObject({ status: 'expired' });
  });

  it('enrolls a browser endpoint from a setup link and records its hardware', async () => {
    const contact = await authenticated(operator)
      .post('/api/v1/contacts')
      .send({ displayName: 'Bay Three Lead' })
      .expect(201);
    const device = await authenticated(operator)
      .post('/api/v1/devices')
      .send({
        contactId: contact.body.id,
        label: 'Bay 3 Browser',
        type: 'web',
        identifier: 'WEB-E2E-001',
      })
      .expect(201);
    // Internal IDs are assigned on registration, before any enrollment.
    expect(device.body.internalId).toMatch(/^NORTHS-\d{4}$/);

    const issued = await authenticated(operator)
      .post(`/api/v1/devices/${device.body.id}/provisioning-codes`)
      .send({})
      .expect(201);
    // One invitation, three presentations.
    expect(issued.body.code).toMatch(/^\d{6}$/);
    expect(issued.body.token).toEqual(expect.any(String));
    expect(issued.body.setupUrl).toContain(
      `/device-setup?t=${issued.body.token}`,
    );

    await request(app.getHttpServer())
      .post('/api/v1/device-enrollment/invitations/resolve')
      .send({ token: `${issued.body.token}x` })
      .expect(401);
    const resolved = await request(app.getHttpServer())
      .post('/api/v1/device-enrollment/invitations/resolve')
      .send({ token: issued.body.token })
      .expect(200);
    expect(resolved.body).toMatchObject({
      organizationName: 'Northstar Test',
      deviceId: device.body.id,
      label: 'Bay 3 Browser',
      identifier: 'WEB-E2E-001',
      internalId: device.body.internalId,
      alreadyPaired: false,
    });
    expect(resolved.body.credential).toBeUndefined();

    const hardwareProfile = {
      userAgent: 'Mozilla/5.0 (Linux; Android 11) Chrome/120',
      manufacturer: null,
      platform: 'Android',
      platformVersion: '11',
      model: 'RealWear Navigator 520',
      browserBrands: [{ brand: 'Chromium', version: '120' }],
      mobile: true,
      screen: { width: 854, height: 480, pixelRatio: 1.5 },
      hardwareConcurrency: 8,
      deviceMemoryGb: 4,
      languages: ['en-US'],
      timeZone: 'Europe/London',
      media: { videoInputs: 1, audioInputs: 1, audioOutputs: 1 },
    };
    const claimed = await request(app.getHttpServer())
      .post('/api/v1/device-enrollment/invitations/claim')
      .send({
        token: issued.body.token,
        hardwareProfile,
        identifier: 'ASSET-BAY-3',
        label: 'Bay 3 Tablet',
        appVersion: '2.0.0-e2e',
      })
      .expect(201);
    expect(claimed.body).toMatchObject({
      credential: expect.any(String),
      accessToken: expect.any(String),
      device: {
        id: device.body.id,
        internalId: device.body.internalId,
        identifier: 'ASSET-BAY-3',
        label: 'Bay 3 Tablet',
      },
    });

    // The invitation is single-use across every presentation it was shown in.
    await request(app.getHttpServer())
      .post('/api/v1/device-enrollment/invitations/claim')
      .send({ token: issued.body.token })
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/device-auth/pair')
      .send({
        organizationSlug: 'northstar-test',
        identifier: 'ASSET-BAY-3',
        code: issued.body.code,
      })
      .expect(409);

    const exchanged = await request(app.getHttpServer())
      .post('/api/v1/device-auth/token')
      .send({ deviceId: device.body.id, credential: claimed.body.credential })
      .expect(201)
      .expect((response) =>
        expect(response.body.accessToken).toEqual(expect.any(String)),
      );

    const beforeConnection = await app
      .get(DataSource)
      .getRepository(Device)
      .findOneByOrFail({ id: device.body.id });
    expect(beforeConnection.status).toBe(DeviceStatus.Offline);

    const queryConnection = await openGateway(
      `?access_token=${encodeURIComponent(exchanged.body.accessToken)}`,
    );
    expect(queryConnection.ready).toMatchObject({
      type: 'gateway.ready',
      heartbeatIntervalSeconds: expect.any(Number),
    });
    queryConnection.socket.send(JSON.stringify({ type: 'session.start' }));
    expect(await nextGatewayMessage(queryConnection.socket)).toMatchObject({
      type: 'heartbeat.ack',
    });
    queryConnection.socket.send(JSON.stringify({ type: 'heartbeat' }));
    expect(await nextGatewayMessage(queryConnection.socket)).toMatchObject({
      type: 'heartbeat.ack',
    });
    await closeGateway(queryConnection.socket);

    const headerConnection = await openGateway('', {
      headers: { Authorization: `Bearer ${exchanged.body.accessToken}` },
    });
    expect(headerConnection.ready.type).toBe('gateway.ready');
    await closeGateway(headerConnection.socket);
    await expectGatewayRejected();

    const stored = await app
      .get(DataSource)
      .getRepository(Device)
      .findOneByOrFail({ id: device.body.id });
    expect(stored.status).toBe(DeviceStatus.Online);
    expect(stored.lastSeenAt).toBeInstanceOf(Date);
    expect(stored.appVersion).toBe('2.0.0-e2e');
    expect(stored.hardwareProfileCapturedAt).toBeInstanceOf(Date);
    expect(stored.hardwareProfile).toMatchObject({
      model: 'RealWear Navigator 520',
      platform: 'Android',
      capturedFrom: 'browser',
    });

    await authenticated(operator)
      .post(`/api/v1/devices/${device.body.id}/unpair`)
      .send({})
      .expect(204);
  });

  it('ingests recordings, retries missing staging, and applies retention idempotently', async () => {
    const database = app.get(DataSource);
    const created = await authenticated(operator)
      .post('/api/v1/calls')
      .send({
        agenda: 'Record compressor inspection',
        mode: 'video',
        recordingMode: 'full',
        consentAcknowledged: true,
        invitedUserIds: [northstar.id],
      })
      .expect(201);
    const callId = created.body.call.id as string;
    await authenticated(northstar)
      .post(`/api/v1/calls/${callId}/join`)
      .send({})
      .expect(201);

    const recording = await database
      .getRepository(RecordingJob)
      .findOneByOrFail({ callId });
    expect(recording.status).toBe(RecordingJobStatus.Recording);
    expect(recording.egressId).toEqual(expect.any(String));

    await webhook({
      eventId: `egress-complete-${callId}`,
      type: 'egress_ended',
      roomName: created.body.call.roomName,
      occurredAt: new Date().toISOString(),
      egress: { egressId: recording.egressId, status: 'complete' },
    }).expect(200);

    await mkdir('/tmp/realwear-e2e-recordings', { recursive: true });
    const stagingFile = join(
      '/tmp/realwear-e2e-recordings',
      `${recording.assetId}.mp4`,
    );
    await writeFile(stagingFile, Buffer.alloc(1024, 7));
    await jobs.processDueRecordingJobs();

    const completed = await database
      .getRepository(RecordingJob)
      .findOneByOrFail({ id: recording.id });
    const readyAsset = await database
      .getRepository(CallAsset)
      .findOneByOrFail({ id: recording.assetId });
    expect(completed.status).toBe(RecordingJobStatus.Completed);
    expect(readyAsset).toMatchObject({
      status: AssetStatus.Ready,
      format: 'mp4',
      sizeBytes: '1024',
    });
    await expect(stat(stagingFile)).rejects.toMatchObject({ code: 'ENOENT' });

    const connected = await authenticated(operator)
      .get(`/api/v1/calls/${callId}/participants`)
      .expect(200);
    for (const [index, participant] of connected.body.entries()) {
      await webhook({
        eventId: `participant-left-${callId}-${index}`,
        type: 'participant_left',
        roomName: created.body.call.roomName,
        occurredAt: new Date().toISOString(),
        participant: {
          identity: participant.mediaIdentity,
          sid: participant.mediaParticipantSid,
        },
      }).expect(200);
    }
    await authenticated(operator)
      .get(`/api/v1/calls/${callId}`)
      .expect(200)
      .expect((response) => {
        expect(response.body).toMatchObject({
          status: 'ended',
          endReason: 'last_participant_left',
        });
      });

    const retryAsset = await database.getRepository(CallAsset).save({
      organizationId: readyAsset.organizationId,
      callId: phase2CallId,
      type: readyAsset.type,
      provider: 'cloudinary',
      providerAssetId: null,
      publicId: null,
      resourceType: readyAsset.resourceType,
      deliveryType: 'authenticated',
      version: null,
      format: null,
      contentType: null,
      sizeBytes: null,
      capturedByUserId: null,
      capturedAt: null,
      status: AssetStatus.Pending,
      metadata: {},
    });
    const retryJob = await database.getRepository(RecordingJob).save({
      organizationId: readyAsset.organizationId,
      callId: phase2CallId,
      assetId: retryAsset.id,
      egressId: `EG_retry_${retryAsset.id}`,
      status: RecordingJobStatus.Ready,
      attempts: 0,
      nextAttemptAt: new Date(0),
      lastError: null,
      completedAt: null,
    });
    await jobs.processRecordingJob(retryJob.id);
    const scheduled = await database
      .getRepository(RecordingJob)
      .findOneByOrFail({ id: retryJob.id });
    expect(scheduled.status).toBe(RecordingJobStatus.Retry);
    expect(scheduled.attempts).toBe(1);
    expect(scheduled.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now());

    const organization = await database
      .getRepository(Organization)
      .findOneByOrFail({ id: readyAsset.organizationId });
    organization.settings = { ...organization.settings, retentionDays: 1 };
    await database.getRepository(Organization).save(organization);
    readyAsset.capturedAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    await database.getRepository(CallAsset).save(readyAsset);
    const firstRetention = await jobs.processRetention(new Date());
    const secondRetention = await jobs.processRetention(new Date());
    expect(firstRetention.deleted).toBe(1);
    expect(secondRetention.deleted).toBe(0);
    expect(
      (
        await database
          .getRepository(CallAsset)
          .findOneByOrFail({ id: readyAsset.id })
      ).status,
    ).toBe(AssetStatus.Deleted);
  });

  it('rejects invalid webhook signatures and cross-tenant invitation targets', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/media/webhooks')
      .set('Authorization', 'Bearer invalid')
      .send({
        eventId: 'invalid-signature-event',
        type: 'room_finished',
        roomName: 'unknown',
      })
      .expect(401);

    await authenticated(operator)
      .post('/api/v1/calls')
      .send({
        agenda: 'Reject cross-tenant invitation',
        mode: 'audio',
        recordingMode: 'off',
        consentAcknowledged: false,
        invitedUserIds: [summit.id],
      })
      .expect(400);
    await authenticated(summit)
      .post(`/api/v1/calls/${phase2CallId}/join`)
      .send({})
      .expect(403);
  });

  it('accepts LiveKit webhooks sent with their real application/webhook+json content type', async () => {
    const created = await authenticated(operator)
      .post('/api/v1/calls')
      .send({
        agenda: 'Verify webhook content type',
        mode: 'audio',
        recordingMode: 'off',
        consentAcknowledged: true,
        invitedUserIds: [northstar.id],
      })
      .expect(201);
    const roomName = created.body.call.roomName as string;

    // LiveKit's real webhook deliveries use this content type, not
    // application/json. Nest's default JSON parser does not recognize it and
    // never populates req.rawBody for it, so every production webhook was
    // rejected with 400 until this content type was handled explicitly.
    await request(app.getHttpServer())
      .post('/api/v1/media/webhooks')
      .set('Authorization', 'Bearer fake-media-webhook')
      .type('application/webhook+json')
      .send(
        JSON.stringify({
          eventId: 'event-real-content-type',
          type: 'participant_joined',
          roomName,
          occurredAt: new Date().toISOString(),
          participant: {
            identity: `user:${operator.id}`,
            sid: 'PA_content_type_session',
          },
        }),
      )
      .expect(200);
  });

  it('resends and revokes invitations without exposing action credentials', async () => {
    const roles = await authenticated(northstar)
      .get('/api/v1/roles')
      .expect(200);
    const viewerRole = roles.body.find(
      (role: { name: string }) => role.name === 'Viewer',
    );
    const created = await authenticated(northstar)
      .post('/api/v1/users')
      .send({
        firstName: 'Invite',
        lastName: 'Lifecycle',
        email: 'invite-lifecycle@northstar.test',
        roleIds: [viewerRole.id],
      })
      .expect(201);
    expect(JSON.stringify(created.body)).not.toMatch(
      /token|acceptanceUrl|passwordHash|digest/i,
    );
    const firstToken = tokenFromLastEmail();
    await app
      .get(DataSource)
      .query(
        'UPDATE "user_invitations" SET "expiresAt" = NOW() - INTERVAL \'1 minute\' WHERE "userId" = $1',
        [created.body.id],
      );
    await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/inspect')
      .send({ token: firstToken })
      .expect(200)
      .expect(({ body }) => expect(body.state).toBe('expired'));

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        organizationSlug: 'northstar-test',
        email: 'invite-lifecycle@northstar.test',
        password: 'UnacceptedPassword123!',
      })
      .expect(401);
    await authenticated(summit)
      .post(`/api/v1/users/${created.body.id}/invitation/resend`)
      .expect(404);
    const resent = await authenticated(northstar)
      .post(`/api/v1/users/${created.body.id}/invitation/resend`)
      .expect(201);
    expect(JSON.stringify(resent.body)).not.toMatch(
      /token|acceptanceUrl|digest/i,
    );
    const secondToken = tokenFromLastEmail();
    expect(secondToken).not.toBe(firstToken);
    await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/inspect')
      .send({ token: firstToken })
      .expect(200)
      .expect(({ body }) => expect(body.state).toBe('revoked'));

    await authenticated(northstar)
      .post(`/api/v1/users/${created.body.id}/invitation/revoke`)
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/inspect')
      .send({ token: secondToken })
      .expect(200)
      .expect(({ body }) => expect(body.state).toBe('revoked'));
    await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: secondToken,
        newPassword: 'InvitationPassword123!',
        passwordConfirmation: 'InvitationPassword123!',
      })
      .expect(409);
  });

  it('keeps failed invitation delivery recoverable through resend', async () => {
    const roles = await authenticated(northstar)
      .get('/api/v1/roles')
      .expect(200);
    const viewerRole = roles.body.find(
      (role: { name: string }) => role.name === 'Viewer',
    );
    fakeEmail.failWithCode = 'provider_unavailable';
    const created = await authenticated(northstar)
      .post('/api/v1/users')
      .send({
        firstName: 'Delivery',
        lastName: 'Failure',
        email: 'delivery-failure@northstar.test',
        roleIds: [viewerRole.id],
      })
      .expect(201);
    fakeEmail.failWithCode = null;
    expect(created.body.invitation).toEqual(
      expect.objectContaining({
        state: 'delivery_failed',
        deliveryStatus: 'failed',
      }),
    );
    await authenticated(northstar)
      .post(`/api/v1/users/${created.body.id}/invitation/resend`)
      .expect(201)
      .expect(({ body }) => expect(body.deliveryStatus).toBe('sent'));
  });

  it('allows exactly one winner when invitation and reset tokens race', async () => {
    const roles = await authenticated(northstar)
      .get('/api/v1/roles')
      .expect(200);
    const viewerRole = roles.body.find(
      (role: { name: string }) => role.name === 'Viewer',
    );
    await authenticated(northstar)
      .post('/api/v1/users')
      .send({
        firstName: 'Concurrent',
        lastName: 'Token',
        email: 'concurrent-token@northstar.test',
        roleIds: [viewerRole.id],
      })
      .expect(201);
    const invitationToken = tokenFromLastEmail();
    const acceptanceBody = {
      token: invitationToken,
      newPassword: 'ConcurrentPassword123!',
      passwordConfirmation: 'ConcurrentPassword123!',
    };
    const acceptanceResults = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/auth/invitations/accept')
        .send(acceptanceBody),
      request(app.getHttpServer())
        .post('/api/v1/auth/invitations/accept')
        .send(acceptanceBody),
    ]);
    expect(acceptanceResults.map((result) => result.status).sort()).toEqual([
      200, 409,
    ]);
    await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/inspect')
      .send({ token: invitationToken })
      .expect(200)
      .expect(({ body }) => expect(body.state).toBe('used'));

    await request(app.getHttpServer())
      .post('/api/v1/auth/password/forgot')
      .send({
        organizationSlug: 'northstar-test',
        email: 'concurrent-token@northstar.test',
      })
      .expect(202);
    const resetToken = tokenFromLastEmail();
    const resetBody = {
      token: resetToken,
      newPassword: 'ConcurrentPassword456!',
      passwordConfirmation: 'ConcurrentPassword456!',
    };
    const resetResults = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/auth/password/reset')
        .send(resetBody),
      request(app.getHttpServer())
        .post('/api/v1/auth/password/reset')
        .send(resetBody),
    ]);
    expect(resetResults.map((result) => result.status).sort()).toEqual([
      200, 409,
    ]);
  });

  it('performs non-enumerating password recovery and invalidates old credentials', async () => {
    const genericUnknown = await request(app.getHttpServer())
      .post('/api/v1/auth/password/forgot')
      .send({
        organizationSlug: 'northstar-test',
        email: 'unknown@northstar.test',
      })
      .expect(202);
    const genericKnown = await request(app.getHttpServer())
      .post('/api/v1/auth/password/forgot')
      .send({
        organizationSlug: 'northstar-test',
        email: 'operator@northstar.test',
      })
      .expect(202);
    expect(genericKnown.body).toEqual(genericUnknown.body);
    const resetToken = tokenFromLastEmail();
    await request(app.getHttpServer())
      .post('/api/v1/auth/password/reset/inspect')
      .send({ token: resetToken })
      .expect(200)
      .expect(({ body }) => expect(body.state).toBe('valid'));
    await request(app.getHttpServer())
      .post('/api/v1/auth/password/reset')
      .send({
        token: resetToken,
        newPassword: 'OperatorPassword456!',
        passwordConfirmation: 'OperatorPassword456!',
      })
      .expect(200);

    await authenticated(operator).get('/api/v1/auth/me').expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', operator.refreshCookie)
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        organizationSlug: 'northstar-test',
        email: 'operator@northstar.test',
        password: 'OperatorPassword123!',
      })
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/password/reset')
      .send({
        token: resetToken,
        newPassword: 'AnotherPassword456!',
        passwordConfirmation: 'AnotherPassword456!',
      })
      .expect(409);
    operator = await login(
      'northstar-test',
      'operator@northstar.test',
      'OperatorPassword456!',
    );
  });

  it('lists only own sessions, revokes one, and requires login after password change', async () => {
    const otherBrowser = await login(
      'northstar-test',
      'operator@northstar.test',
      'OperatorPassword456!',
    );
    const listed = await request(app.getHttpServer())
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${operator.accessToken}`)
      .set('Cookie', operator.refreshCookie)
      .expect(200);
    expect(listed.body.length).toBeGreaterThanOrEqual(2);
    expect(
      listed.body.every(
        (session: Record<string, unknown>) =>
          !('tokenHash' in session) && !('familyId' in session),
      ),
    ).toBe(true);
    const other = listed.body.find(
      (session: { current: boolean; revokedAt: string | null }) =>
        !session.current && !session.revokedAt,
    );
    await authenticated(operator)
      .delete(`/api/v1/auth/sessions/${other.id}`)
      .expect(200)
      .expect(({ body }) => expect(body.currentSessionRevoked).toBe(false));
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', otherBrowser.refreshCookie)
      .expect(401);

    const current = listed.body.find(
      (session: { current: boolean }) => session.current,
    );
    await request(app.getHttpServer())
      .delete(`/api/v1/auth/sessions/${current.id}`)
      .set('Authorization', `Bearer ${operator.accessToken}`)
      .set('Cookie', operator.refreshCookie)
      .expect(200)
      .expect(({ body, headers }) => {
        expect(body.currentSessionRevoked).toBe(true);
        expect(headers['set-cookie']?.[0]).toContain('refresh_token=;');
      });
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', operator.refreshCookie)
      .expect(401);

    await authenticated(operator)
      .post('/api/v1/auth/password/change')
      .send({
        currentPassword: 'OperatorPassword456!',
        newPassword: 'OperatorPassword789!',
        passwordConfirmation: 'OperatorPassword789!',
      })
      .expect(204);
    await authenticated(operator).get('/api/v1/auth/me').expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        organizationSlug: 'northstar-test',
        email: 'operator@northstar.test',
        password: 'OperatorPassword456!',
      })
      .expect(401);
    operator = await login(
      'northstar-test',
      'operator@northstar.test',
      'OperatorPassword789!',
    );
    await authenticated(operator)
      .post('/api/v1/auth/sessions/revoke-all')
      .expect(204);
    await authenticated(operator).get('/api/v1/auth/me').expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', operator.refreshCookie)
      .expect(401);
    operator = await login(
      'northstar-test',
      'operator@northstar.test',
      'OperatorPassword789!',
    );
  });

  it('enforces account invalidation and last-administrator invariants in the API', async () => {
    await authenticated(northstar)
      .patch(`/api/v1/users/${northstar.id}`)
      .send({ status: 'disabled' })
      .expect(409);
    const roles = await authenticated(northstar)
      .get('/api/v1/roles')
      .expect(200);
    const operatorRole = roles.body.find(
      (role: { name: string }) => role.name === 'Operator',
    );
    await authenticated(northstar)
      .put(`/api/v1/users/${northstar.id}/roles`)
      .send({ roleIds: [operatorRole.id] })
      .expect(409);

    await authenticated(northstar)
      .patch(`/api/v1/users/${operator.id}`)
      .send({ status: 'disabled' })
      .expect(200);
    await authenticated(operator).get('/api/v1/auth/me').expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', operator.refreshCookie)
      .expect(401);
  });

  it('persists safe delivery and audit evidence without token-bearing content', async () => {
    const database = app.get(DataSource);
    const deliveries = await database.getRepository(EmailDelivery).find();
    expect(deliveries.length).toBeGreaterThan(0);
    expect(
      deliveries.every(
        (delivery) =>
          !('html' in delivery) &&
          !('text' in delivery) &&
          !('token' in delivery) &&
          !('url' in delivery),
      ),
    ).toBe(true);

    const audits = await database.getRepository(AuditLog).find();
    const actions = new Set(audits.map((audit) => audit.action));
    for (const action of [
      'user.invited',
      'user.invitation_sent',
      'user.invitation_send_failed',
      'user.invitation_resent',
      'user.invitation_revoked',
      'user.invitation_accepted',
      'auth.password_reset_requested',
      'auth.password_reset_completed',
      'auth.password_changed',
      'auth.session_revoked',
      'auth.sessions_revoked_all',
      'auth.refresh_replay_detected',
      'user.disabled',
    ]) {
      expect(actions).toContain(action);
    }
    const contexts = JSON.stringify(audits.map((audit) => audit.context));
    expect(contexts).not.toContain('OperatorPassword');
    expect(contexts).not.toContain('#token=');
    expect(contexts).not.toMatch(/\$argon2/i);
  });

  it('enforces platform MFA replay resistance and recovery', async () => {
    const ownerEmail = process.env.PLATFORM_OWNER_EMAIL!;
    const ownerPassword = process.env.PLATFORM_OWNER_PASSWORD!;
    const totp = new OTPAuth.TOTP({
      issuer: 'FIELDLINE Platform',
      label: ownerEmail,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(platformSetupKey),
    });
    const firstChallenge = await request(app.getHttpServer())
      .post('/api/v1/platform/auth/login')
      .send({ email: ownerEmail, password: ownerPassword })
      .expect(200);
    const futureCode = totp.generate({ timestamp: Date.now() + 30_000 });
    await request(app.getHttpServer())
      .post('/api/v1/platform/auth/mfa/verify')
      .send({
        challengeToken: firstChallenge.body.challengeToken,
        mfaCode: futureCode,
      })
      .expect(200);
    const replayChallenge = await request(app.getHttpServer())
      .post('/api/v1/platform/auth/login')
      .send({ email: ownerEmail, password: ownerPassword })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/platform/auth/mfa/verify')
      .send({
        challengeToken: replayChallenge.body.challengeToken,
        mfaCode: futureCode,
      })
      .expect(401);

    const recoveryChallenge = await request(app.getHttpServer())
      .post('/api/v1/platform/auth/login')
      .send({ email: ownerEmail, password: ownerPassword })
      .expect(200);
    const recovered = await request(app.getHttpServer())
      .post('/api/v1/platform/auth/mfa/verify')
      .send({
        challengeToken: recoveryChallenge.body.challengeToken,
        recoveryCode: platformRecoveryCodes[0],
      })
      .expect(200);
    platformOwner = {
      id: recovered.body.user.id,
      accessToken: recovered.body.accessToken,
      refreshCookie: (
        recovered.headers['set-cookie'] as unknown as string[]
      )[0].split(';')[0],
    };
  });

  it('invites an MFA-protected auditor and enforces the independent catalog', async () => {
    const roles = await platformAuthenticated(platformOwner)
      .get('/api/v1/platform/roles')
      .expect(200);
    const auditorRole = roles.body.find(
      (role: { name: string }) => role.name === 'PlatformAuditor',
    );
    await platformAuthenticated(platformOwner)
      .post('/api/v1/platform/users')
      .send({
        email: 'auditor@fieldline.test',
        firstName: 'Avery',
        lastName: 'Auditor',
        roleIds: [auditorRole.id],
      })
      .expect(201);
    const invitationToken = tokenFromLastEmail();
    await request(app.getHttpServer())
      .post('/api/v1/platform/auth/invitations/inspect')
      .send({ token: invitationToken })
      .expect(200)
      .expect((response) => expect(response.body.state).toBe('valid'));
    await request(app.getHttpServer())
      .post('/api/v1/platform/auth/invitations/accept')
      .send({
        token: invitationToken,
        newPassword: 'AuditorPlatformPassword123!',
        passwordConfirmation: 'AuditorPlatformPassword123!',
      })
      .expect(200);
    const login = await request(app.getHttpServer())
      .post('/api/v1/platform/auth/login')
      .send({
        email: 'auditor@fieldline.test',
        password: 'AuditorPlatformPassword123!',
      })
      .expect(200);
    const enrollment = await request(app.getHttpServer())
      .post('/api/v1/platform/auth/mfa/enrollment')
      .send({ challengeToken: login.body.challengeToken })
      .expect(200);
    const totp = new OTPAuth.TOTP({
      issuer: 'FIELDLINE Platform',
      label: 'auditor@fieldline.test',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(enrollment.body.setupKey),
    });
    const verified = await request(app.getHttpServer())
      .post('/api/v1/platform/auth/mfa/verify')
      .send({
        challengeToken: login.body.challengeToken,
        mfaCode: totp.generate(),
      })
      .expect(200);
    const auditor: Session = {
      id: verified.body.user.id,
      accessToken: verified.body.accessToken,
      refreshCookie: (
        verified.headers['set-cookie'] as unknown as string[]
      )[0].split(';')[0],
    };
    await platformAuthenticated(auditor)
      .get('/api/v1/platform/operations')
      .expect(200);
    await platformAuthenticated(auditor)
      .get('/api/v1/platform/users')
      .expect(403);
    await platformAuthenticated(auditor).get('/api/v1/contacts').expect(401);

    const audit = await platformAuthenticated(auditor)
      .get('/api/v1/platform/audit')
      .expect(200);
    expect(
      audit.body.data.some(
        (record: { action: string }) =>
          record.action === 'platform.permission_denied',
      ),
    ).toBe(true);
    const auditId = audit.body.data[0].id as string;
    await platformAuthenticated(auditor)
      .patch(`/api/v1/platform/audit/${auditId}`)
      .send({ context: {} })
      .expect(404);
    await platformAuthenticated(auditor)
      .delete(`/api/v1/platform/audit/${auditId}`)
      .expect(404);
  });

  it('provisions idempotently, suspends centrally, reactivates, and purges resumably', async () => {
    const emailCount = fakeEmail.deliveries.length;
    const created = await platformAuthenticated(platformOwner)
      .post('/api/v1/platform/tenants')
      .send({
        name: 'Lifecycle Laboratory',
        slug: 'lifecycle-lab',
        adminEmail: 'admin@lifecycle.test',
        adminFirstName: 'Lifecycle',
        adminLastName: 'Admin',
      })
      .expect(201);
    const organizationId = created.body.id as string;
    const invitationToken = tokenFromLastEmail();
    await platformAuthenticated(platformOwner)
      .post('/api/v1/platform/tenants')
      .send({
        name: 'Lifecycle Laboratory',
        slug: 'lifecycle-lab',
        adminEmail: 'admin@lifecycle.test',
        adminFirstName: 'Lifecycle',
        adminLastName: 'Admin',
      })
      .expect(201)
      .expect((response) =>
        expect(response.body.alreadyProvisioned).toBe(true),
      );
    expect(fakeEmail.deliveries).toHaveLength(emailCount + 1);
    await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: invitationToken,
        newPassword: 'LifecycleAdminPassword123!',
        passwordConfirmation: 'LifecycleAdminPassword123!',
      })
      .expect(200);
    const tenant = await login(
      'lifecycle-lab',
      'admin@lifecycle.test',
      'LifecycleAdminPassword123!',
    );
    const contact = await authenticated(tenant)
      .post('/api/v1/contacts')
      .send({ displayName: 'Lifecycle Wearer' })
      .expect(201);
    const device = await authenticated(tenant)
      .post('/api/v1/devices')
      .send({
        contactId: contact.body.id,
        label: 'Lifecycle headset',
        type: 'realwear',
        identifier: 'RW-LIFECYCLE-001',
      })
      .expect(201);
    const provisioning = await authenticated(tenant)
      .post(`/api/v1/devices/${device.body.id}/provisioning-codes`)
      .send({})
      .expect(201);
    const paired = await request(app.getHttpServer())
      .post('/api/v1/device-auth/pair')
      .send({
        organizationSlug: 'lifecycle-lab',
        identifier: 'RW-LIFECYCLE-001',
        code: provisioning.body.code,
      })
      .expect(201);
    const database = app.get(DataSource);
    const call = await database.getRepository(Call).save({
      organizationId,
      initiatedByUserId: tenant.id,
      initiatedByDeviceId: null,
      agenda: 'Lifecycle purge verification',
      context: {},
      mode: CallMode.Video,
      recordingMode: RecordingMode.Screenshots,
      status: CallStatus.Active,
      roomName: `purge-${organizationId}`,
      startedAt: new Date(),
      endedAt: null,
      endReason: null,
      consentAcknowledged: true,
    });
    await database.getRepository(CallAsset).save({
      organizationId,
      callId: call.id,
      type: AssetType.Screenshot,
      provider: 'cloudinary',
      providerAssetId: 'immutable-lifecycle-asset',
      publicId: 'organizations/lifecycle/asset',
      resourceType: AssetResourceType.Image,
      deliveryType: 'authenticated',
      version: '1',
      format: 'jpg',
      contentType: 'image/jpeg',
      sizeBytes: '1024',
      capturedByUserId: tenant.id,
      capturedAt: new Date(),
      status: AssetStatus.Ready,
      metadata: {},
    });

    await platformAuthenticated(platformOwner)
      .post(`/api/v1/platform/tenants/${organizationId}/suspend`)
      .expect(201);
    await authenticated(tenant).get('/api/v1/contacts').expect(401);
    await authenticated(tenant)
      .get(`/api/v1/calls/${call.id}/assets`)
      .expect(401);
    await authenticated(tenant)
      .post('/api/v1/calls')
      .send({
        agenda: 'Suspended tenant must not call',
        mode: 'video',
        recordingMode: 'off',
        consentAcknowledged: false,
        targets: [],
      })
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', tenant.refreshCookie)
      .expect(401);
    await expect(
      app.get(AuthService).login(
        {
          organizationSlug: 'lifecycle-lab',
          email: 'admin@lifecycle.test',
          password: 'LifecycleAdminPassword123!',
        },
        { ip: '127.0.0.1', userAgent: 'e2e-suspension-check' },
      ),
    ).rejects.toMatchObject({
      response: {
        error: 'organization_suspended',
      },
    });
    await deviceAuthenticated(paired.body.accessToken)
      .get('/api/v1/device/calls/invitations')
      .expect(401);

    await platformAuthenticated(platformOwner)
      .post(`/api/v1/platform/tenants/${organizationId}/reactivate`)
      .expect(201);
    const restoredResult = await app.get(AuthService).login(
      {
        organizationSlug: 'lifecycle-lab',
        email: 'admin@lifecycle.test',
        password: 'LifecycleAdminPassword123!',
      },
      { ip: '127.0.0.1', userAgent: 'e2e-reactivation-check' },
    );
    const restored: Session = {
      id: restoredResult.user.id,
      accessToken: restoredResult.accessToken,
      refreshCookie: restoredResult.refreshToken,
    };
    await authenticated(restored).get('/api/v1/contacts').expect(200);
    await deviceAuthenticated(paired.body.accessToken)
      .get('/api/v1/device/calls/invitations')
      .expect(401);

    await platformAuthenticated(platformOwner)
      .delete(`/api/v1/platform/tenants/${organizationId}`)
      .send({ slug: 'lifecycle-lab', acknowledgement: 'DELETE' })
      .expect(200);
    await database.getRepository(Organization).update(organizationId, {
      purgeNextAttemptAt: new Date(Date.now() - 1_000),
    });
    fakeAsset.shouldFail = true;
    await expect(jobs.processOrganizationPurges()).resolves.toMatchObject({
      failed: 1,
    });
    expect(
      await database.getRepository(Organization).findOne({
        where: { id: organizationId },
        withDeleted: true,
      }),
    ).toMatchObject({ purgeStatus: OrganizationPurgeStatus.Failed });
    fakeAsset.shouldFail = false;
    await database.getRepository(Organization).update(organizationId, {
      purgeNextAttemptAt: new Date(Date.now() - 1_000),
    });
    await expect(jobs.processOrganizationPurges()).resolves.toMatchObject({
      completed: 1,
    });
    expect(
      await database.getRepository(Organization).findOne({
        where: { id: organizationId },
        withDeleted: true,
      }),
    ).toBeNull();
    expect(fakeAsset.deleted).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          providerAssetId: 'immutable-lifecycle-asset',
        }),
      ]),
    );
    const platformAudit = await database.getRepository(PlatformAuditLog).find({
      where: { organizationId },
    });
    expect(platformAudit.map((record) => record.action)).toEqual(
      expect.arrayContaining([
        'platform.tenant.deletion_scheduled',
        'platform.tenant.purge_failed',
        'platform.tenant.purge_completed',
      ]),
    );
  });

  it('lets a platform administrator change password and replace MFA', async () => {
    const security = await platformAuthenticated(platformOwner)
      .get('/api/v1/platform/auth/security')
      .expect(200);
    expect(security.body).toEqual({
      mfa: {
        required: true,
        enrolledAt: expect.any(String),
        recoveryCodesRemaining: 9,
      },
    });

    await platformAuthenticated(platformOwner)
      .post('/api/v1/platform/auth/password/change')
      .send({
        currentPassword: 'IncorrectPlatformPassword123!',
        newPassword: 'ChangedPlatformPassword123!',
        passwordConfirmation: 'ChangedPlatformPassword123!',
      })
      .expect(401);

    await platformAuthenticated(platformOwner)
      .post('/api/v1/platform/auth/password/change')
      .send({
        currentPassword: process.env.PLATFORM_OWNER_PASSWORD,
        newPassword: 'ChangedPlatformPassword123!',
        passwordConfirmation: 'ChangedPlatformPassword123!',
      })
      .expect(204);
    await platformAuthenticated(platformOwner)
      .get('/api/v1/platform/auth/security')
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/platform/auth/refresh')
      .set('Cookie', platformOwner.refreshCookie)
      .expect(401);

    const login = await request(app.getHttpServer())
      .post('/api/v1/platform/auth/login')
      .send({
        email: process.env.PLATFORM_OWNER_EMAIL,
        password: 'ChangedPlatformPassword123!',
      })
      .expect(200);
    expect(login.body.next).toBe('mfa');
    const verified = await request(app.getHttpServer())
      .post('/api/v1/platform/auth/mfa/verify')
      .send({
        challengeToken: login.body.challengeToken,
        recoveryCode: platformRecoveryCodes[1],
      })
      .expect(200);
    const replacementSession: Session = {
      id: verified.body.user.id as string,
      accessToken: verified.body.accessToken as string,
      refreshCookie: (
        verified.headers['set-cookie'] as unknown as string[]
      )[0].split(';')[0],
    };

    await platformAuthenticated(replacementSession)
      .post('/api/v1/platform/auth/mfa/reset')
      .send({
        currentPassword: 'ChangedPlatformPassword123!',
        recoveryCode: platformRecoveryCodes[2],
      })
      .expect(204);
    await platformAuthenticated(replacementSession)
      .get('/api/v1/platform/auth/security')
      .expect(401);
    const enrollmentLogin = await request(app.getHttpServer())
      .post('/api/v1/platform/auth/login')
      .send({
        email: process.env.PLATFORM_OWNER_EMAIL,
        password: 'ChangedPlatformPassword123!',
      })
      .expect(200);
    expect(enrollmentLogin.body.next).toBe('enroll');
    const enrollment = await request(app.getHttpServer())
      .post('/api/v1/platform/auth/mfa/enrollment')
      .send({ challengeToken: enrollmentLogin.body.challengeToken })
      .expect(200);
    const replacementTotp = new OTPAuth.TOTP({
      issuer: 'FIELDLINE Platform',
      label: process.env.PLATFORM_OWNER_EMAIL!,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(enrollment.body.setupKey),
    });
    const enrolled = await request(app.getHttpServer())
      .post('/api/v1/platform/auth/mfa/verify')
      .send({
        challengeToken: enrollmentLogin.body.challengeToken,
        mfaCode: replacementTotp.generate(),
      })
      .expect(200);
    const restoredSession: Session = {
      id: enrolled.body.user.id as string,
      accessToken: enrolled.body.accessToken as string,
      refreshCookie: (
        enrolled.headers['set-cookie'] as unknown as string[]
      )[0].split(';')[0],
    };
    await platformAuthenticated(restoredSession)
      .post('/api/v1/platform/auth/password/change')
      .send({
        currentPassword: 'ChangedPlatformPassword123!',
        newPassword: process.env.PLATFORM_OWNER_PASSWORD,
        passwordConfirmation: process.env.PLATFORM_OWNER_PASSWORD,
      })
      .expect(204);

    const audits = await app
      .get(DataSource)
      .getRepository(PlatformAuditLog)
      .find({
        where: { platformUserId: platformOwner.id },
      });
    expect(audits.map((audit) => audit.action)).toEqual(
      expect.arrayContaining([
        'platform.auth.password_changed',
        'platform.auth.mfa_reset',
      ]),
    );
  });

  it('rate limits repeated platform password attempts', async () => {
    let limited = false;
    for (let attempt = 0; attempt < 13; attempt += 1) {
      const response = await request(app.getHttpServer())
        .post('/api/v1/platform/auth/login')
        .send({
          email: 'rate-limit-probe@fieldline.test',
          password: 'InvalidPlatformPassword123!',
        });
      expect([401, 429]).toContain(response.status);
      if (response.status === 429) {
        limited = true;
        break;
      }
    }
    expect(limited).toBe(true);
  });

  function authenticated(session: Session) {
    const token = 'Bearer ' + session.accessToken;
    return {
      get: (path: string) =>
        request(app.getHttpServer()).get(path).set('Authorization', token),
      post: (path: string) =>
        request(app.getHttpServer()).post(path).set('Authorization', token),
      put: (path: string) =>
        request(app.getHttpServer()).put(path).set('Authorization', token),
      patch: (path: string) =>
        request(app.getHttpServer()).patch(path).set('Authorization', token),
      delete: (path: string) =>
        request(app.getHttpServer()).delete(path).set('Authorization', token),
    };
  }

  function webhook(body: Record<string, unknown>) {
    return request(app.getHttpServer())
      .post('/api/v1/media/webhooks')
      .set('Authorization', 'Bearer fake-media-webhook')
      .send(body);
  }

  function deviceAuthenticated(accessToken: string) {
    const token = 'Bearer ' + accessToken;
    return {
      get: (path: string) =>
        request(app.getHttpServer()).get(path).set('Authorization', token),
      post: (path: string) =>
        request(app.getHttpServer()).post(path).set('Authorization', token),
    };
  }

  async function onboard(name: string, slug: string, adminEmail: string) {
    await platformAuthenticated(platformOwner)
      .post('/api/v1/platform/tenants')
      .send({
        name,
        slug,
        adminEmail,
        adminFirstName: admin.adminFirstName,
        adminLastName: admin.adminLastName,
      })
      .expect(201);
    const token = tokenFromLastEmail();
    await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .send({
        token,
        newPassword: admin.adminPassword,
        passwordConfirmation: admin.adminPassword,
      })
      .expect(200);
  }

  async function platformLoginAndEnroll(): Promise<Session> {
    const login = await request(app.getHttpServer())
      .post('/api/v1/platform/auth/login')
      .send({
        email: process.env.PLATFORM_OWNER_EMAIL,
        password: process.env.PLATFORM_OWNER_PASSWORD,
      })
      .expect(200);
    expect(login.body.next).toBe('enroll');
    const enrollment = await request(app.getHttpServer())
      .post('/api/v1/platform/auth/mfa/enrollment')
      .send({ challengeToken: login.body.challengeToken })
      .expect(200);
    platformSetupKey = enrollment.body.setupKey as string;
    const totp = new OTPAuth.TOTP({
      issuer: 'FIELDLINE Platform',
      label: process.env.PLATFORM_OWNER_EMAIL!,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(enrollment.body.setupKey),
    });
    const verified = await request(app.getHttpServer())
      .post('/api/v1/platform/auth/mfa/verify')
      .send({
        challengeToken: login.body.challengeToken,
        mfaCode: totp.generate(),
      })
      .expect(200);
    platformRecoveryCodes = verified.body.recoveryCodes as string[];
    expect(platformRecoveryCodes).toHaveLength(10);
    const cookies = verified.headers['set-cookie'] as unknown as string[];
    return {
      id: verified.body.user.id as string,
      accessToken: verified.body.accessToken as string,
      refreshCookie: cookies[0].split(';')[0],
    };
  }

  async function login(
    organizationSlug: string,
    email: string,
    password: string,
  ): Promise<Session> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ organizationSlug, email, password })
      .expect(200);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    return {
      id: response.body.user.id as string,
      accessToken: response.body.accessToken as string,
      refreshCookie: cookies[0].split(';')[0],
    };
  }

  function platformAuthenticated(session: Session) {
    const token = 'Bearer ' + session.accessToken;
    return {
      get: (path: string) =>
        request(app.getHttpServer()).get(path).set('Authorization', token),
      post: (path: string) =>
        request(app.getHttpServer()).post(path).set('Authorization', token),
      put: (path: string) =>
        request(app.getHttpServer()).put(path).set('Authorization', token),
      patch: (path: string) =>
        request(app.getHttpServer()).patch(path).set('Authorization', token),
      delete: (path: string) =>
        request(app.getHttpServer()).delete(path).set('Authorization', token),
    };
  }

  async function inviteAndActivate(
    administrator: Session,
    firstName: string,
    lastName: string,
    email: string,
    roleName: string,
    password: string,
  ) {
    const roles = await authenticated(administrator)
      .get('/api/v1/roles')
      .expect(200);
    const role = roles.body.find(
      (candidate: { name: string }) => candidate.name === roleName,
    );
    const created = await authenticated(administrator)
      .post('/api/v1/users')
      .send({ firstName, lastName, email, roleIds: [role.id] })
      .expect(201);
    const delivery = fakeEmail.deliveries.at(-1);
    const match = delivery?.html.match(/#token=([^"&<]+)/);
    expect(match?.[1]).toBeTruthy();
    const token = decodeURIComponent(match![1]);
    await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/inspect')
      .send({ token })
      .expect(200)
      .expect((response) => expect(response.body.state).toBe('valid'));
    await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .send({
        token,
        newPassword: password,
        passwordConfirmation: password,
      })
      .expect(200);
    return created.body as { id: string };
  }

  function tokenFromLastEmail() {
    const delivery = fakeEmail.deliveries.at(-1);
    const match = delivery?.html.match(/#token=([^"&<]+)/);
    expect(match?.[1]).toBeTruthy();
    return decodeURIComponent(match![1]);
  }

  function gatewayUrl(suffix = '') {
    const address = app.getHttpServer().address() as AddressInfo;
    return `ws://127.0.0.1:${address.port}/device-gateway${suffix}`;
  }

  function messagingGatewayUrl(ticket: string) {
    const address = app.getHttpServer().address() as AddressInfo;
    return `ws://127.0.0.1:${address.port}/messaging-gateway?ticket=${encodeURIComponent(ticket)}`;
  }

  function openMessagingGateway(ticket: string) {
    return new Promise<{
      socket: WebSocket;
      ready: Record<string, unknown>;
    }>((resolve, reject) => {
      const socket = new WebSocket(messagingGatewayUrl(ticket));
      socket.once('error', reject);
      socket.once('message', (raw) => {
        resolve({
          socket,
          ready: JSON.parse(gatewayMessageText(raw)) as Record<string, unknown>,
        });
      });
    });
  }

  function nextMessagingMessage(socket: WebSocket) {
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('Timed out waiting for messaging event')),
        5000,
      );
      socket.once('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
      socket.once('message', (raw) => {
        clearTimeout(timer);
        resolve(JSON.parse(gatewayMessageText(raw)) as Record<string, unknown>);
      });
    });
  }

  function expectMessagingGatewayRejected(ticket: string) {
    return new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(messagingGatewayUrl(ticket));
      socket.once('unexpected-response', (_request, response) => {
        try {
          expect(response.statusCode).toBe(401);
          response.once('end', resolve);
          response.resume();
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      });
      socket.once('open', () =>
        reject(new Error('Messaging gateway unexpectedly opened')),
      );
      socket.once('error', () => undefined);
    });
  }

  function openGateway(suffix = '', options?: ClientOptions) {
    return new Promise<{
      socket: WebSocket;
      ready: Record<string, unknown>;
    }>((resolve, reject) => {
      const socket = new WebSocket(gatewayUrl(suffix), options);
      socket.once('error', reject);
      socket.once('message', (raw) => {
        resolve({
          socket,
          ready: JSON.parse(gatewayMessageText(raw)) as Record<string, unknown>,
        });
      });
    });
  }

  function nextGatewayMessage(socket: WebSocket) {
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      socket.once('error', reject);
      socket.once('message', (raw) =>
        resolve(JSON.parse(gatewayMessageText(raw)) as Record<string, unknown>),
      );
    });
  }

  function expectGatewayRejected() {
    return new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(gatewayUrl());
      socket.once('unexpected-response', (_request, response) => {
        try {
          expect(response.statusCode).toBe(401);
          response.once('end', resolve);
          response.resume();
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      });
      socket.once('open', () =>
        reject(new Error('Gateway unexpectedly opened')),
      );
      socket.once('error', () => undefined);
    });
  }

  function closeGateway(socket: WebSocket) {
    return new Promise<void>((resolve) => {
      socket.once('close', () => resolve());
      socket.close();
    });
  }

  function gatewayMessageText(raw: RawData) {
    if (Buffer.isBuffer(raw)) return raw.toString('utf8');
    if (Array.isArray(raw)) return Buffer.concat(raw).toString('utf8');
    return Buffer.from(raw).toString('utf8');
  }
});
