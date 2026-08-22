import { ConfigService } from '@nestjs/config';
import {
  Call,
  CallInvitation,
  CallInvitee,
  CallParticipant,
  CallStatus,
  RecordingJob,
} from '../database/entities';
import { CallStateMachine } from './call-state-machine';
import { CallsService } from './calls.service';

function chainableUpdateBuilder() {
  const builder: Record<string, jest.Mock> = {};
  builder.update = jest.fn(() => builder);
  builder.set = jest.fn(() => builder);
  builder.where = jest.fn(() => builder);
  builder.andWhere = jest.fn(() => builder);
  builder.execute = jest.fn().mockResolvedValue(undefined);
  return builder;
}

function createHarness(options: {
  call: Partial<Call> & { id: string; organizationId: string };
  roomState?: { exists: boolean; participantCount: number };
  connectedParticipants?: number;
  participantDeviceIds?: string[];
  invitedDeviceIds?: string[];
  recordingJob?: { egressId: string | null } | null;
}) {
  const call = { context: {}, ...options.call } as Call;

  const callRepo = {
    findOne: jest.fn().mockResolvedValue(call),
    find: jest.fn().mockResolvedValue([call]),
    save: jest.fn((value: Call) => {
      Object.assign(call, value);
      return Promise.resolve(call);
    }),
  };
  const participantRepo = {
    count: jest.fn().mockResolvedValue(options.connectedParticipants ?? 0),
    find: jest
      .fn()
      .mockResolvedValue(
        (options.participantDeviceIds ?? []).map((deviceId) => ({ deviceId })),
      ),
    update: jest.fn().mockResolvedValue(undefined),
    createQueryBuilder: jest.fn(() => chainableUpdateBuilder()),
  };
  const invitationRepo = {
    find: jest.fn().mockResolvedValue(
      (options.invitedDeviceIds ?? []).map((invitedDeviceId) => ({
        invitedDeviceId,
      })),
    ),
    createQueryBuilder: jest.fn(() => chainableUpdateBuilder()),
  };
  const inviteeRepo = {
    update: jest.fn().mockResolvedValue(undefined),
  };
  const recordingJobRepo = {
    findOne: jest.fn().mockResolvedValue(options.recordingJob ?? null),
  };

  const reposByEntity = new Map<unknown, unknown>([
    [Call, callRepo],
    [CallParticipant, participantRepo],
    [CallInvitation, invitationRepo],
    [CallInvitee, inviteeRepo],
    [RecordingJob, recordingJobRepo],
  ]);
  const manager = {
    getRepository: (entity: unknown) => {
      const repo = reposByEntity.get(entity);
      if (!repo) throw new Error(`No mock repository for ${String(entity)}`);
      return repo;
    },
  };
  const dataSource = {
    transaction: jest.fn((work: (manager: unknown) => unknown) =>
      Promise.resolve(work(manager)),
    ),
  };

  const media = {
    getRoomState: jest
      .fn()
      .mockResolvedValue(
        options.roomState ?? { exists: true, participantCount: 1 },
      ),
    stopRecording: jest.fn().mockResolvedValue(undefined),
    endRoom: jest.fn().mockResolvedValue(undefined),
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const controls = { closeForCall: jest.fn().mockResolvedValue(undefined) };
  const gateway = {
    publishDeviceEvent: jest.fn().mockResolvedValue(undefined),
  };
  const config = new ConfigService({});

  const service = new CallsService(
    dataSource as never,
    callRepo as never,
    participantRepo as never,
    {} as never,
    invitationRepo as never,
    inviteeRepo as never,
    recordingJobRepo as never,
    media as never,
    {} as never,
    audit as never,
    config,
    new CallStateMachine(),
    gateway as never,
    controls as never,
    {} as never,
  );

  return {
    service,
    call,
    dataSource,
    media,
    audit,
    controls,
    gateway,
    callRepo,
  };
}

describe('CallsService stale-call reconciliation', () => {
  it('reconciles a Ringing call whose LiveKit room is already gone', async () => {
    const { service, call, media, audit } = createHarness({
      call: {
        id: 'call-1',
        organizationId: 'org-1',
        status: CallStatus.Ringing,
        roomName: 'consultation-call-1',
      },
      roomState: { exists: false, participantCount: 0 },
    });

    await expect(service.reconcileStaleCalls()).resolves.toEqual({
      scanned: 1,
      reconciled: 1,
    });
    expect(media.getRoomState).toHaveBeenCalledWith('consultation-call-1');
    expect(call.status).toBe(CallStatus.Failed);
    expect(call.endReason).toBe('reconciled_stale');
    expect(call.context).toMatchObject({ reconciled: true });
    expect(media.endRoom).toHaveBeenCalledWith('consultation-call-1');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'call.reconciled' }),
    );
  });

  it('ends an Active call whose LiveKit room is already gone', async () => {
    const { service, call } = createHarness({
      call: {
        id: 'call-2',
        organizationId: 'org-1',
        status: CallStatus.Active,
        roomName: 'consultation-call-2',
      },
      roomState: { exists: false, participantCount: 0 },
    });

    await expect(service.reconcileStaleCalls()).resolves.toEqual({
      scanned: 1,
      reconciled: 1,
    });
    expect(call.status).toBe(CallStatus.Ended);
    expect(call.endReason).toBe('reconciled_stale');
  });

  it('leaves a call alone whose room still reports a connected participant', async () => {
    const { service, call, media } = createHarness({
      call: {
        id: 'call-3',
        organizationId: 'org-1',
        status: CallStatus.Active,
        roomName: 'consultation-call-3',
      },
      roomState: { exists: true, participantCount: 1 },
    });

    await expect(service.reconcileStaleCalls()).resolves.toEqual({
      scanned: 1,
      reconciled: 0,
    });
    expect(call.status).toBe(CallStatus.Active);
    expect(media.endRoom).not.toHaveBeenCalled();
  });
});

describe('CallsService end()', () => {
  it('ends an active call, stops recording, tears down the room, and audits it', async () => {
    const { service, call, media, controls, audit, gateway } = createHarness({
      call: {
        id: 'call-4',
        organizationId: 'org-1',
        status: CallStatus.Active,
        roomName: 'consultation-call-4',
        initiatedByDeviceId: 'device-host',
      },
      participantDeviceIds: ['device-joined', 'device-host'],
      invitedDeviceIds: ['device-ringing', 'device-joined'],
      recordingJob: { egressId: 'egress-4' },
    });

    await service.end('org-1', 'call-4', { id: 'user-1' });

    expect(call.status).toBe(CallStatus.Ended);
    expect(call.endReason).toBe('host_ended');
    expect(gateway.publishDeviceEvent).toHaveBeenCalledTimes(3);
    for (const deviceId of ['device-host', 'device-joined', 'device-ringing']) {
      expect(gateway.publishDeviceEvent).toHaveBeenCalledWith(
        deviceId,
        'org-1',
        'call.ended',
        expect.objectContaining({
          callId: 'call-4',
          status: CallStatus.Ended,
          endReason: 'host_ended',
          endedAt: call.endedAt!.toISOString(),
        }),
      );
    }
    expect(media.stopRecording).toHaveBeenCalledWith('egress-4');
    expect(media.endRoom).toHaveBeenCalledWith('consultation-call-4');
    expect(gateway.publishDeviceEvent.mock.invocationCallOrder[0]).toBeLessThan(
      media.endRoom.mock.invocationCallOrder[0],
    );
    expect(controls.closeForCall).toHaveBeenCalledWith(
      'org-1',
      'call-4',
      'host_ended',
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'call.end', actorUserId: 'user-1' }),
    );
  });

  it('is a no-op for a call that has already ended', async () => {
    const { service, call, audit, dataSource, gateway } = createHarness({
      call: {
        id: 'call-5',
        organizationId: 'org-1',
        status: CallStatus.Ended,
        endReason: 'host_ended',
        roomName: 'consultation-call-5',
      },
    });

    await service.end('org-1', 'call-5', { id: 'user-1' });

    expect(dataSource.transaction).toHaveBeenCalled();
    expect(call.status).toBe(CallStatus.Ended);
    expect(audit.record).not.toHaveBeenCalled();
    expect(gateway.publishDeviceEvent).not.toHaveBeenCalled();
  });

  it('keeps the ended call authoritative when notification and cleanup fail', async () => {
    const { service, call, gateway, media, controls, audit } = createHarness({
      call: {
        id: 'call-9',
        organizationId: 'org-1',
        status: CallStatus.Active,
        roomName: 'consultation-call-9',
      },
      invitedDeviceIds: ['device-9'],
      recordingJob: { egressId: 'egress-9' },
    });
    gateway.publishDeviceEvent.mockRejectedValueOnce(new Error('redis down'));
    controls.closeForCall.mockRejectedValueOnce(new Error('control cleanup'));
    media.stopRecording.mockRejectedValueOnce(new Error('egress cleanup'));
    media.endRoom.mockRejectedValueOnce(new Error('livekit cleanup'));

    await expect(
      service.end('org-1', 'call-9', { id: 'user-1' }),
    ).resolves.toMatchObject({ status: CallStatus.Ended });

    expect(call.endReason).toBe('host_ended');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'call.end' }),
    );
  });
});

describe('CallsService leaveAsDevice()', () => {
  const device = { id: 'device-1', organizationId: 'org-1' } as never;

  it('ends the call when the leaving device was the last connected participant', async () => {
    const { service, call, controls, audit } = createHarness({
      call: {
        id: 'call-6',
        organizationId: 'org-1',
        status: CallStatus.Active,
        roomName: 'consultation-call-6',
      },
      connectedParticipants: 0,
    });

    await service.leaveAsDevice(device, 'call-6');

    expect(call.status).toBe(CallStatus.Ended);
    expect(call.endReason).toBe('last_participant_left');
    expect(controls.closeForCall).toHaveBeenCalledWith(
      'org-1',
      'call-6',
      'call_ended',
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'device.call.left' }),
    );
  });

  it('leaves the call running when other participants remain', async () => {
    const { service, call, controls } = createHarness({
      call: {
        id: 'call-7',
        organizationId: 'org-1',
        status: CallStatus.Active,
        roomName: 'consultation-call-7',
      },
      connectedParticipants: 1,
    });

    await service.leaveAsDevice(device, 'call-7');

    expect(call.status).toBe(CallStatus.Active);
    expect(controls.closeForCall).not.toHaveBeenCalled();
  });

  it('does nothing for a call that is already terminal', async () => {
    const { service, dataSource } = createHarness({
      call: {
        id: 'call-8',
        organizationId: 'org-1',
        status: CallStatus.Failed,
        roomName: 'consultation-call-8',
      },
    });

    await service.leaveAsDevice(device, 'call-8');

    expect(dataSource.transaction).not.toHaveBeenCalled();
  });
});
