import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { ASSET_PROVIDER } from '../src/assets/asset-provider';
import { FakeAssetProvider } from '../src/assets/fake-asset.provider';
import { configureApp } from '../src/configure-app';
import {
  AssetStatus,
  CallAsset,
  ControlGrant,
  Device,
  DeviceSession,
  DeviceStatus,
  Organization,
  RecordingJob,
  RecordingJobStatus,
} from '../src/database/entities';
import { JobsService } from '../src/jobs/jobs.service';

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
  let phase2CallId: string;
  let jobs: JobsService;

  const admin = {
    adminFirstName: 'Test',
    adminLastName: 'Admin',
    adminPassword: 'TestPassword123!',
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ASSET_PROVIDER)
      .useValue(new FakeAssetProvider())
      .compile();
    app = module.createNestApplication({ rawBody: true });
    configureApp(app, { swagger: false });
    await app.init();
    jobs = app.get(JobsService);
    const database = app.get(DataSource);
    await database.dropDatabase();
    await database.synchronize();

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

    const createdOperator = await authenticated(northstar)
      .post('/api/v1/users')
      .send({
        firstName: 'Field',
        lastName: 'Operator',
        email: 'operator@northstar.test',
        status: 'active',
        temporaryPassword: 'OperatorPassword123!',
      })
      .expect(201);
    const roles = await authenticated(northstar)
      .get('/api/v1/roles')
      .expect(200);
    const operatorRole = roles.body.find(
      (role: { name: string }) => role.name === 'Operator',
    );
    await authenticated(northstar)
      .put('/api/v1/users/' + createdOperator.body.id + '/roles')
      .send({ roleIds: [operatorRole.id] })
      .expect(200);
    operator = await login(
      'northstar-test',
      'operator@northstar.test',
      'OperatorPassword123!',
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('rotates refresh sessions and rejects replay of an old token', async () => {
    const first = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', northstar.refreshCookie)
      .expect(200);
    expect(first.body.accessToken).toEqual(expect.any(String));

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', northstar.refreshCookie)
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
    const createdUser = await authenticated(northstar)
      .post('/api/v1/users')
      .send({
        firstName: 'View',
        lastName: 'Only',
        email: 'viewer@northstar.test',
        status: 'active',
        temporaryPassword: 'ViewerPassword123!',
      })
      .expect(201);
    const roles = await authenticated(northstar)
      .get('/api/v1/roles')
      .expect(200);
    const viewerRole = roles.body.find(
      (role: { name: string }) => role.name === 'Viewer',
    );
    await authenticated(northstar)
      .put('/api/v1/users/' + createdUser.body.id + '/roles')
      .send({ roleIds: [viewerRole.id] })
      .expect(200);
    const viewer = await login(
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
        mode: 'video',
        recordingMode: 'off',
        consentAcknowledged: false,
        invitedUserIds: [northstar.id],
      })
      .expect(403);
  });

  it('runs an invited call through verified participant events and screenshot finalization', async () => {
    const created = await authenticated(operator)
      .post('/api/v1/calls')
      .send({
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
      })
      .expect(201);
    expect(paired.body).toMatchObject({
      credential: expect.any(String),
      accessToken: expect.any(String),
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

    const created = await authenticated(operator)
      .post('/api/v1/calls')
      .send({
        mode: 'video',
        recordingMode: 'screenshots',
        consentAcknowledged: true,
        invitedDeviceIds: [device.body.id],
      })
      .expect(201);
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
    await authenticated(operator)
      .post(`/api/v1/devices/${device.body.id}/unpair`)
      .send({})
      .expect(204);
    await deviceAuthenticated(paired.body.accessToken)
      .get('/api/v1/device/calls/invitations')
      .expect(401);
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

    await request(app.getHttpServer())
      .post('/api/v1/device-auth/token')
      .send({ deviceId: device.body.id, credential: claimed.body.credential })
      .expect(201)
      .expect((response) =>
        expect(response.body.accessToken).toEqual(expect.any(String)),
      );

    const stored = await app
      .get(DataSource)
      .getRepository(Device)
      .findOneByOrFail({ id: device.body.id });
    expect(stored.status).toBe(DeviceStatus.Offline);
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
    await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .send({ name, slug, adminEmail, ...admin })
      .expect(201);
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
});
