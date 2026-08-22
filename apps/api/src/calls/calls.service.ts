import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import {
  DataSource,
  type EntityManager,
  In,
  IsNull,
  LessThanOrEqual,
  Repository,
} from 'typeorm';
import { ASSET_PROVIDER, type AssetProvider } from '../assets/asset-provider';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PageQueryDto, pageResponse } from '../common/dto/page-query.dto';
import {
  AssetResourceType,
  AssetStatus,
  AssetType,
  Call,
  CallAsset,
  CallInvitation,
  CallInvitationStatus,
  CallInvitee,
  CallInviteeStatus,
  CallParticipant,
  CallStatus,
  Contact,
  ControlGrant,
  ControlGrantStatus,
  Device,
  DeviceStatus,
  MediaWebhookEvent,
  Organization,
  ParticipantRole,
  ParticipantType,
  RecordingJob,
  RecordingJobStatus,
  RecordingMode,
  User,
  UserStatus,
} from '../database/entities';
import {
  MEDIA_PROVIDER,
  type MediaProvider,
  type MediaWebhookEvent as VerifiedMediaWebhookEvent,
} from '../media/media-provider';
import { CallStateMachine } from './call-state-machine';
import {
  CompleteScreenshotDto,
  CreateCallDto,
  DeviceCreateCallDto,
  InvitationResponse,
} from './dto/call.dto';
import type { AuthenticatedDevice } from '../device-gateway/device-auth.types';
import { DeviceGatewayService } from '../device-gateway/device-gateway.service';
import { ControlGrantsService } from './control-grants.service';
import { ConsultationTargetService } from './consultation-target.service';
import type { ResolvedConsultationTargets } from './consultation-target.types';

interface ActorContext {
  id: string;
  ip?: string;
  userAgent?: string;
}

const ALLOWED_SCREENSHOT_FORMATS = new Map([
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
  ['avif', 'image/avif'],
]);

@Injectable()
export class CallsService {
  private readonly logger = new Logger(CallsService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Call) private readonly calls: Repository<Call>,
    @InjectRepository(CallParticipant)
    private readonly participants: Repository<CallParticipant>,
    @InjectRepository(CallAsset)
    private readonly assets: Repository<CallAsset>,
    @InjectRepository(CallInvitation)
    private readonly invitations: Repository<CallInvitation>,
    @InjectRepository(CallInvitee)
    private readonly invitees: Repository<CallInvitee>,
    @InjectRepository(RecordingJob)
    private readonly recordingJobs: Repository<RecordingJob>,
    @Inject(MEDIA_PROVIDER) private readonly media: MediaProvider,
    @Inject(ASSET_PROVIDER) private readonly assetProvider: AssetProvider,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly stateMachine: CallStateMachine,
    private readonly gateway: DeviceGatewayService,
    private readonly controls: ControlGrantsService,
    private readonly targetService: ConsultationTargetService,
  ) {}

  async create(
    organizationId: string,
    user: AuthenticatedUser,
    input: CreateCallDto,
    actor: ActorContext,
  ) {
    const organization = await this.dataSource
      .getRepository(Organization)
      .findOne({ where: { id: organizationId } });
    if (!organization) throw new NotFoundException('Organization not found');
    const recordingMode =
      input.recordingMode ?? organization.settings.defaultRecordingMode;
    if (recordingMode !== RecordingMode.Off) {
      if (!user.permissions.includes('call.record')) {
        throw new ForbiddenException('Missing permission: call.record');
      }
      if (!input.consentAcknowledged) {
        throw new BadRequestException(
          'Consent acknowledgement is required when capture is enabled',
        );
      }
    }

    const expiresAt = new Date(
      Date.now() +
        this.config.get<number>('CALL_INVITATION_TTL_SECONDS', 900) * 1000,
    );
    const { call, targets } = await this.dataSource.transaction(
      async (manager) => {
        // Preview is informational. Resolve again through this transaction so
        // tenant membership and route callability are authoritative at save.
        const targets = await this.targetService.resolve(
          organizationId,
          input,
          { type: 'user', id: user.id },
          manager,
        );
        const callRepository = manager.getRepository(Call);
        const created = await callRepository.save(
          callRepository.create({
            organizationId,
            initiatedByUserId: user.id,
            initiatedByDeviceId: null,
            agenda: input.agenda.trim(),
            context: {
              invitedGroupIds: input.invitedGroupIds ?? [],
              expandedTargets: targets,
            },
            mode: input.mode,
            recordingMode,
            status: CallStatus.Created,
            roomName: null,
            startedAt: null,
            endedAt: null,
            endReason: null,
            consentAcknowledged: input.consentAcknowledged,
          }),
        );
        await this.saveResolvedInvitees(
          manager,
          organizationId,
          created.id,
          targets,
          expiresAt,
        );
        return { call: created, targets };
      },
    );

    let roomName: string | null = null;
    try {
      roomName = (
        await this.media.createRoom({
          organizationId,
          callId: call.id,
          recordingMode,
        })
      ).roomName;
      this.stateMachine.assertTransition(call.status, CallStatus.Ringing);
      call.roomName = roomName;
      call.status = CallStatus.Ringing;
      await this.calls.save(call);
      const connection = await this.issueConnection(call, user, 'host');
      await this.simulateFakeJoin(call, user);
      await this.publishRings(
        call,
        await this.onlineDeviceIds(targets.deviceIds),
        user.id,
        `${user.firstName} ${user.lastName}`,
      );
      await this.audit.record({
        organizationId,
        actorUserId: user.id,
        action: 'call.create',
        targetType: 'call',
        targetId: call.id,
        ip: actor.ip,
        userAgent: actor.userAgent,
        context: {
          mode: call.mode,
          recordingMode,
          invitationCount: targets.userIds.length + targets.deviceIds.length,
        },
      });
      return { call, connection };
    } catch (error) {
      if (roomName) {
        await this.media.endRoom(roomName).catch(() => undefined);
      }
      await this.failCallSetup(call.id, organizationId);
      await this.audit.record({
        organizationId,
        actorUserId: user.id,
        action: 'call.create.failed',
        targetType: 'call',
        targetId: call.id,
        context: { reason: 'media_provider_setup' },
      });
      throw new ServiceUnavailableException(
        'The consultation room could not be created',
        { cause: error },
      );
    }
  }

  targets(
    organizationId: string,
    search: string | undefined,
    includeDevices: boolean,
    user: AuthenticatedUser,
  ) {
    return this.targetService.discover(organizationId, search, includeDevices, {
      type: 'user',
      id: user.id,
    });
  }

  async preview(
    organizationId: string,
    user: AuthenticatedUser,
    input: CreateCallDto,
  ) {
    const [targets, organization] = await Promise.all([
      this.targetService.resolve(organizationId, input, {
        type: 'user',
        id: user.id,
      }),
      this.dataSource
        .getRepository(Organization)
        .findOne({ where: { id: organizationId } }),
    ]);
    if (!organization) throw new NotFoundException('Organization not found');
    const recordingMode =
      input.recordingMode ?? organization.settings.defaultRecordingMode;
    if (
      recordingMode !== RecordingMode.Off &&
      !user.permissions.includes('call.record')
    ) {
      throw new ForbiddenException('Missing permission: call.record');
    }
    return {
      agenda: input.agenda.trim(),
      selectedKeys: targets.selectedKeys,
      invitees: targets.invitees,
      warnings: targets.warnings,
      recordingMode,
      consentRequired: recordingMode !== RecordingMode.Off,
      consentAcknowledged: input.consentAcknowledged,
      logicalInviteeCount: targets.invitees.length,
      deliveryCount: targets.userIds.length + targets.deviceIds.length,
    };
  }

  async list(
    organizationId: string,
    query: PageQueryDto,
    user: AuthenticatedUser,
  ) {
    const builder = this.calls
      .createQueryBuilder('call')
      .loadRelationCountAndMap('call.participantCount', 'call.participants')
      .loadRelationCountAndMap('call.assetCount', 'call.assets')
      .where('call.organizationId = :organizationId', { organizationId })
      .andWhere('call.deletedAt IS NULL');
    if (query.search?.trim()) {
      builder.andWhere('call.agenda ILIKE :agendaSearch', {
        agendaSearch: `%${query.search.trim()}%`,
      });
    }
    if (query.filter) {
      try {
        const filters = JSON.parse(query.filter) as Record<string, unknown>;
        if (typeof filters.status === 'string') {
          builder.andWhere('call.status = :status', { status: filters.status });
        }
        if (typeof filters.mode === 'string') {
          builder.andWhere('call.mode = :mode', { mode: filters.mode });
        }
      } catch {
        // Invalid optional filters are ignored, matching Phase 1 behavior.
      }
    }
    const allowedSort = new Set([
      'createdAt',
      'startedAt',
      'endedAt',
      'status',
    ]);
    const [field, requestedDirection] = (query.sort ?? 'createdAt:desc').split(
      ':',
    );
    const sort = allowedSort.has(field) ? field : 'createdAt';
    const direction = requestedDirection === 'asc' ? 'ASC' : 'DESC';
    const [data, total] = await builder
      .orderBy('call.' + sort, direction)
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return pageResponse(
      await this.withJoinability(organizationId, data, user),
      total,
      query,
    );
  }

  async createFromDevice(
    device: AuthenticatedDevice,
    input: DeviceCreateCallDto,
  ) {
    if (!device.capabilities.includes('call')) {
      throw new ForbiddenException('This credential cannot initiate calls');
    }
    const expiresAt = new Date(
      Date.now() +
        this.config.get<number>('CALL_INVITATION_TTL_SECONDS', 900) * 1000,
    );
    const { call, targets } = await this.dataSource.transaction(
      async (manager) => {
        const targets = await this.targetService.resolve(
          device.organizationId,
          input,
          { type: 'device', id: device.id, contactId: device.contactId },
          manager,
        );
        const repository = manager.getRepository(Call);
        const created = await repository.save(
          repository.create({
            organizationId: device.organizationId,
            initiatedByUserId: null,
            initiatedByDeviceId: device.id,
            agenda: input.agenda.trim(),
            context: { expandedTargets: targets, initiatedBy: 'device' },
            mode: input.mode,
            recordingMode: RecordingMode.Off,
            status: CallStatus.Created,
            roomName: null,
            startedAt: null,
            endedAt: null,
            endReason: null,
            consentAcknowledged: false,
          }),
        );
        await this.saveResolvedInvitees(
          manager,
          device.organizationId,
          created.id,
          targets,
          expiresAt,
        );
        return { call: created, targets };
      },
    );
    try {
      call.roomName = (
        await this.media.createRoom({
          organizationId: device.organizationId,
          callId: call.id,
          recordingMode: RecordingMode.Off,
        })
      ).roomName;
      call.status = CallStatus.Ringing;
      await this.calls.save(call);
      const connection = await this.issueDeviceConnection(call, device, 'host');
      await this.simulateFakeDeviceJoin(call, device);
      await this.publishRings(
        call,
        await this.onlineDeviceIds(targets.deviceIds),
        null,
        device.label,
      );
      await this.audit.record({
        organizationId: device.organizationId,
        actorUserId: null,
        action: 'device.call.created',
        targetType: 'call',
        targetId: call.id,
        context: {
          deviceId: device.id,
          invitationCount: targets.userIds.length + targets.deviceIds.length,
        },
      });
      return { call, connection };
    } catch (error) {
      if (call.roomName)
        await this.media.endRoom(call.roomName).catch(() => undefined);
      await this.failCallSetup(call.id, device.organizationId);
      throw new ServiceUnavailableException(
        'The consultation room could not be created',
        { cause: error },
      );
    }
  }

  async listDeviceInvitations(device: AuthenticatedDevice) {
    await this.expireInvitations(device.organizationId);
    return this.invitations.find({
      where: {
        organizationId: device.organizationId,
        invitedDeviceId: device.id,
        status: In([
          CallInvitationStatus.Invited,
          CallInvitationStatus.Accepted,
        ]),
      },
      relations: { call: true },
      order: { createdAt: 'DESC' },
    });
  }

  async respondAsDevice(
    device: AuthenticatedDevice,
    callId: string,
    response: InvitationResponse,
  ) {
    const invitation = await this.invitations.findOne({
      where: {
        organizationId: device.organizationId,
        callId,
        invitedDeviceId: device.id,
      },
      relations: { call: true },
    });
    if (!invitation) throw new NotFoundException('Invitation not found');
    if (invitation.expiresAt <= new Date()) {
      invitation.status = CallInvitationStatus.Expired;
      invitation.respondedAt = new Date();
      await this.invitations.save(invitation);
      throw new ConflictException('This invitation has expired');
    }
    if (invitation.status !== CallInvitationStatus.Invited) {
      throw new ConflictException('This invitation is no longer actionable');
    }
    invitation.status =
      response === InvitationResponse.Accept
        ? CallInvitationStatus.Accepted
        : CallInvitationStatus.Declined;
    invitation.respondedAt = new Date();
    await this.invitations.save(invitation);
    if (invitation.status === CallInvitationStatus.Accepted) {
      await this.acceptDelivery(invitation, false);
    } else {
      await this.declineDelivery(invitation);
      await this.failWhenNoInviteesRemain(invitation.call);
    }
    await this.audit.record({
      organizationId: device.organizationId,
      actorUserId: null,
      action: 'device.call.invitation.responded',
      targetType: 'call',
      targetId: callId,
      context: { deviceId: device.id, response },
    });
    return invitation;
  }

  async joinAsDevice(device: AuthenticatedDevice, callId: string) {
    const call = await this.calls.findOne({
      where: { id: callId, organizationId: device.organizationId },
    });
    if (
      !call ||
      ![CallStatus.Ringing, CallStatus.Active].includes(call.status)
    ) {
      throw new ConflictException('This call is no longer available');
    }
    const isHost = call.initiatedByDeviceId === device.id;
    if (!isHost) {
      const invitation = await this.invitations.findOne({
        where: {
          callId,
          organizationId: device.organizationId,
          invitedDeviceId: device.id,
        },
      });
      if (!invitation)
        throw new ForbiddenException('No invitation for this call');
      if (
        ![CallInvitationStatus.Invited, CallInvitationStatus.Accepted].includes(
          invitation.status,
        )
      ) {
        throw new ConflictException('This invitation is no longer actionable');
      }
      invitation.status = CallInvitationStatus.Accepted;
      invitation.respondedAt ??= new Date();
      await this.invitations.save(invitation);
      await this.acceptDelivery(invitation, false);
    }
    const connection = await this.issueDeviceConnection(
      call,
      device,
      isHost ? 'host' : 'participant',
    );
    await this.simulateFakeDeviceJoin(call, device);
    await this.audit.record({
      organizationId: device.organizationId,
      actorUserId: null,
      action: 'device.call.joined',
      targetType: 'call',
      targetId: call.id,
      context: { deviceId: device.id, role: isHost ? 'host' : 'participant' },
    });
    return {
      call: (await this.calls.findOne({ where: { id: call.id } })) ?? call,
      connection,
    };
  }

  /**
   * Explicit device-initiated leave. Previously a device closing the app
   * only tore down its local LiveKit connection and relied entirely on
   * LiveKit's own disconnect webhook (and its 15-minute emptyTimeout grace)
   * to tell the backend anything happened — this gives the common "wearer
   * closes the app" path a direct signal instead.
   */
  async leaveAsDevice(device: AuthenticatedDevice, callId: string) {
    const call = await this.calls.findOne({
      where: { id: callId, organizationId: device.organizationId },
    });
    if (!call) throw new NotFoundException('Call not found');
    if (this.stateMachine.isTerminal(call.status)) return call;
    const now = new Date();
    const result = await this.dataSource.transaction(async (manager) => {
      await manager
        .getRepository(CallParticipant)
        .createQueryBuilder()
        .update()
        .set({ leftAt: now })
        .where('callId = :callId', { callId })
        .andWhere('organizationId = :organizationId', {
          organizationId: device.organizationId,
        })
        .andWhere('deviceId = :deviceId', { deviceId: device.id })
        .andWhere('leftAt IS NULL')
        .execute();
      const fresh = await manager.getRepository(Call).findOne({
        where: { id: callId, organizationId: device.organizationId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!fresh)
        return { call, closed: false, egressId: null as string | null };
      const closed = await this.closeCallIfNoParticipantsRemain(
        manager,
        fresh,
        now,
      );
      if (!closed) return { call: fresh, closed: false, egressId: null };
      const job = await manager.getRepository(RecordingJob).findOne({
        where: { callId, organizationId: device.organizationId },
      });
      return { call: fresh, closed: true, egressId: job?.egressId ?? null };
    });
    if (result.closed) {
      await this.controls.closeForCall(
        device.organizationId,
        callId,
        'call_ended',
      );
      if (result.egressId) {
        await this.media.stopRecording(result.egressId).catch(() => undefined);
      }
      if (result.call.roomName) {
        await this.media.endRoom(result.call.roomName).catch(() => undefined);
      }
    }
    await this.audit.record({
      organizationId: device.organizationId,
      actorUserId: null,
      action: 'device.call.left',
      targetType: 'call',
      targetId: callId,
      context: { deviceId: device.id },
    });
    return result.call;
  }

  async listInvitations(organizationId: string, userId: string) {
    await this.expireInvitations(organizationId, userId);
    const invitations = await this.invitations.find({
      where: {
        organizationId,
        invitedUserId: userId,
        status: In([
          CallInvitationStatus.Invited,
          CallInvitationStatus.Accepted,
        ]),
      },
      relations: { call: true },
      order: { createdAt: 'DESC' },
    });
    const hostIds = [
      ...new Set(
        invitations.map((item) => item.call.initiatedByUserId).filter(Boolean),
      ),
    ] as string[];
    const hosts = hostIds.length
      ? await this.dataSource.getRepository(User).find({
          where: { id: In(hostIds), organizationId },
        })
      : [];
    const byId = new Map(hosts.map((host) => [host.id, host]));
    return invitations.map((invitation) => {
      const host = invitation.call.initiatedByUserId
        ? byId.get(invitation.call.initiatedByUserId)
        : undefined;
      return {
        ...invitation,
        host: host
          ? {
              id: host.id,
              firstName: host.firstName,
              lastName: host.lastName,
            }
          : null,
      };
    });
  }

  async listQueue(organizationId: string, userId: string) {
    await this.expireInvitations(organizationId, userId);
    const invitations = await this.invitations.find({
      where: {
        organizationId,
        invitedUserId: userId,
        status: In([
          CallInvitationStatus.Invited,
          CallInvitationStatus.Accepted,
        ]),
        call: {
          status: In([CallStatus.Ringing, CallStatus.Active]),
        },
      },
      relations: { call: true },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    const callIds = invitations.map((invitation) => invitation.callId);
    const participants = callIds.length
      ? await this.participants.find({
          where: { organizationId, userId, callId: In(callIds) },
          order: { createdAt: 'ASC' },
        })
      : [];
    const openParticipants = await this.participants.find({
      where: { organizationId, userId, leftAt: IsNull() },
      select: { callId: true },
    });
    const currentCallIds = new Set(
      openParticipants.map((participant) => participant.callId),
    );
    const previouslyJoinedCallIds = new Set(
      participants
        .filter((participant) => participant.joinedAt)
        .map((participant) => participant.callId),
    );
    const callerUserIds = [
      ...new Set(
        invitations
          .map((invitation) => invitation.call.initiatedByUserId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const callerDeviceIds = [
      ...new Set(
        invitations
          .map((invitation) => invitation.call.initiatedByDeviceId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const [users, devices] = await Promise.all([
      callerUserIds.length
        ? this.dataSource.getRepository(User).find({
            where: { organizationId, id: In(callerUserIds) },
            withDeleted: true,
          })
        : [],
      callerDeviceIds.length
        ? this.dataSource.getRepository(Device).find({
            where: { organizationId, id: In(callerDeviceIds) },
            relations: { contact: true },
            withDeleted: true,
          })
        : [],
    ]);
    const usersById = new Map(users.map((user) => [user.id, user]));
    const devicesById = new Map(devices.map((device) => [device.id, device]));
    const hasCurrentCall = currentCallIds.size > 0;
    const serverTime = new Date().toISOString();
    return {
      serverTime,
      entries: invitations.map((invitation) => {
        const call = invitation.call;
        const isCurrent = currentCallIds.has(call.id);
        const user = call.initiatedByUserId
          ? usersById.get(call.initiatedByUserId)
          : undefined;
        const device = call.initiatedByDeviceId
          ? devicesById.get(call.initiatedByDeviceId)
          : undefined;
        const hasAgenda = Boolean(call.agenda?.trim());
        return {
          invitationId: invitation.id,
          callId: call.id,
          agenda: hasAgenda ? call.agenda!.trim() : 'Agenda not recorded',
          legacyAgenda: !hasAgenda,
          mode: call.mode,
          recordingMode: call.recordingMode,
          invitationStatus: invitation.status,
          callStatus: call.status,
          createdAt: invitation.createdAt,
          expiresAt: invitation.expiresAt,
          isCurrent,
          action: isCurrent
            ? ('none' as const)
            : hasCurrentCall
              ? ('switch' as const)
              : previouslyJoinedCallIds.has(call.id)
                ? ('rejoin' as const)
                : ('join' as const),
          actionReason: isCurrent ? 'This is the current consultation' : null,
          caller: user
            ? {
                type: 'user' as const,
                id: user.id,
                displayName: `${user.firstName} ${user.lastName}`,
                endpointLabel: 'Portal',
              }
            : device
              ? {
                  type: 'device' as const,
                  id: device.id,
                  displayName: device.contact?.displayName ?? device.label,
                  endpointLabel: device.label,
                }
              : {
                  type: call.initiatedByDeviceId
                    ? ('device' as const)
                    : ('user' as const),
                  id:
                    call.initiatedByDeviceId ??
                    call.initiatedByUserId ??
                    call.id,
                  displayName: 'Organization colleague',
                  endpointLabel: call.initiatedByDeviceId
                    ? 'Field device'
                    : 'Portal',
                },
        };
      }),
    };
  }

  async join(organizationId: string, callId: string, user: AuthenticatedUser) {
    await this.expireInvitations(organizationId, user.id);
    const hostedCall = await this.calls.findOne({
      where: {
        id: callId,
        organizationId,
        initiatedByUserId: user.id,
      },
    });
    if (hostedCall) {
      if (
        ![CallStatus.Ringing, CallStatus.Active].includes(hostedCall.status)
      ) {
        throw new ConflictException('This call is no longer available');
      }
      const connection = await this.issueConnection(hostedCall, user, 'host');
      await this.simulateFakeJoin(hostedCall, user);
      await this.audit.record({
        organizationId,
        actorUserId: user.id,
        action: 'call.joined',
        targetType: 'call',
        targetId: hostedCall.id,
        context: { role: 'host' },
      });
      return {
        call:
          (await this.calls.findOne({ where: { id: hostedCall.id } })) ??
          hostedCall,
        connection,
      };
    }
    const invitation = await this.invitations.findOne({
      where: { organizationId, callId, invitedUserId: user.id },
      relations: { call: true },
    });
    if (!invitation)
      throw new ForbiddenException('No invitation for this call');
    if (invitation.status === CallInvitationStatus.Expired) {
      throw new ConflictException('This invitation has expired');
    }
    if (
      ![CallInvitationStatus.Invited, CallInvitationStatus.Accepted].includes(
        invitation.status,
      )
    ) {
      throw new ConflictException('This invitation is no longer actionable');
    }
    if (
      ![CallStatus.Ringing, CallStatus.Active].includes(invitation.call.status)
    ) {
      throw new ConflictException('This call is no longer available');
    }
    if (invitation.status === CallInvitationStatus.Invited) {
      invitation.status = CallInvitationStatus.Accepted;
      invitation.respondedAt = new Date();
      await this.invitations.save(invitation);
      await this.acceptDelivery(invitation, false);
    }
    const connection = await this.issueConnection(
      invitation.call,
      user,
      'participant',
    );
    await this.simulateFakeJoin(invitation.call, user);
    await this.audit.record({
      organizationId,
      actorUserId: user.id,
      action: 'call.joined',
      targetType: 'call',
      targetId: invitation.call.id,
      context: { role: 'participant' },
    });
    return {
      call:
        (await this.calls.findOne({ where: { id: invitation.call.id } })) ??
        invitation.call,
      connection,
    };
  }

  async leaveAsUser(
    organizationId: string,
    callId: string,
    userId: string,
    switchToCallId: string | undefined,
    actor: ActorContext,
  ) {
    if (switchToCallId === callId) {
      throw new BadRequestException('Switch target must be a different call');
    }
    if (switchToCallId) {
      await this.assertUserMayJoinCall(organizationId, switchToCallId, userId);
    }
    const now = new Date();
    const result = await this.dataSource.transaction(async (manager) => {
      const call = await manager.getRepository(Call).findOne({
        where: { id: callId, organizationId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!call) throw new NotFoundException('Call not found');
      const isHost = call.initiatedByUserId === userId;
      const invitation = isHost
        ? null
        : await manager.getRepository(CallInvitation).findOne({
            where: { organizationId, callId, invitedUserId: userId },
          });
      if (!isHost && !invitation) {
        throw new ForbiddenException('No invitation for this call');
      }
      if (this.stateMachine.isTerminal(call.status)) {
        return {
          call,
          left: false,
          closed: false,
          egressId: null as string | null,
        };
      }
      const update = await manager
        .getRepository(CallParticipant)
        .createQueryBuilder()
        .update()
        .set({ leftAt: now })
        .where('callId = :callId', { callId })
        .andWhere('organizationId = :organizationId', { organizationId })
        .andWhere('userId = :userId', { userId })
        .andWhere('leftAt IS NULL')
        .execute();
      const closed = await this.closeCallIfNoParticipantsRemain(
        manager,
        call,
        now,
      );
      const job = closed
        ? await manager.getRepository(RecordingJob).findOne({
            where: { callId, organizationId },
          })
        : null;
      return {
        call,
        left: Boolean(update.affected),
        closed,
        egressId: job?.egressId ?? null,
      };
    });
    if (result.closed) {
      await this.controls.closeForCall(organizationId, callId, 'call_ended');
      if (result.egressId) {
        await this.media.stopRecording(result.egressId).catch(() => undefined);
      }
      if (result.call.roomName) {
        await this.media.endRoom(result.call.roomName).catch(() => undefined);
      }
    }
    if (result.left) {
      await this.audit.record({
        organizationId,
        actorUserId: userId,
        action: 'call.left',
        targetType: 'call',
        targetId: callId,
        ip: actor.ip,
        userAgent: actor.userAgent,
        context: { closed: result.closed },
      });
      if (switchToCallId) {
        await this.audit.record({
          organizationId,
          actorUserId: userId,
          action: 'call.switched',
          targetType: 'call',
          targetId: switchToCallId,
          ip: actor.ip,
          userAgent: actor.userAgent,
          context: { fromCallId: callId, toCallId: switchToCallId },
        });
      }
    }
    return result.call;
  }

  async respond(
    organizationId: string,
    callId: string,
    userId: string,
    response: InvitationResponse,
  ) {
    await this.expireInvitations(organizationId, userId);
    const invitation = await this.invitations.findOne({
      where: { organizationId, callId, invitedUserId: userId },
      relations: { call: true },
    });
    if (!invitation) throw new NotFoundException('Invitation not found');
    if (invitation.status === CallInvitationStatus.Expired) {
      throw new ConflictException('This invitation has expired');
    }
    if (invitation.status !== CallInvitationStatus.Invited) {
      if (
        (response === InvitationResponse.Accept &&
          invitation.status === CallInvitationStatus.Accepted) ||
        (response === InvitationResponse.Decline &&
          invitation.status === CallInvitationStatus.Declined)
      ) {
        return invitation;
      }
      throw new ConflictException('This invitation has already been answered');
    }
    invitation.status =
      response === InvitationResponse.Accept
        ? CallInvitationStatus.Accepted
        : CallInvitationStatus.Declined;
    invitation.respondedAt = new Date();
    await this.invitations.save(invitation);
    if (invitation.status === CallInvitationStatus.Accepted) {
      await this.acceptDelivery(invitation, false);
    } else {
      await this.declineDelivery(invitation);
      await this.failWhenNoInviteesRemain(invitation.call);
    }
    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'call.invitation.responded',
      targetType: 'call',
      targetId: callId,
      context: { response },
    });
    return invitation;
  }

  async end(organizationId: string, callId: string, actor: ActorContext) {
    return this.terminateCall(organizationId, callId, {
      actorUserId: actor.id,
      ip: actor.ip,
      userAgent: actor.userAgent,
      auditAction: 'call.end',
      reasonFor: (target) =>
        target === CallStatus.Ended ? 'host_ended' : 'host_cancelled',
    });
  }

  /**
   * Admin escape hatch for a call the reconciliation sweep couldn't safely
   * resolve on its own (e.g. the media provider itself is unreachable) —
   * same cleanup path as a normal host end, just explicitly forced.
   */
  async forceEnd(organizationId: string, callId: string, actor: ActorContext) {
    return this.terminateCall(organizationId, callId, {
      actorUserId: actor.id,
      ip: actor.ip,
      userAgent: actor.userAgent,
      auditAction: 'call.force_end',
      reasonFor: () => 'admin_force_ended',
    });
  }

  /**
   * Finds calls stuck in Ringing/Active well past a safety threshold and
   * reconciles them against the media provider's own room state, instead of
   * relying solely on a LiveKit webhook that may have been lost — the same
   * failure mode already handled for recordings by sweepStuckRecordingJobs.
   */
  async reconcileStaleCalls(now = new Date()) {
    const ringingTtlMs =
      this.config.get<number>('CALL_INVITATION_TTL_SECONDS', 900) * 1000;
    const ringingThreshold = new Date(now.getTime() - ringingTtlMs * 2);
    const activeThreshold = new Date(now.getTime() - 16 * 60_000);
    const stuck = await this.calls.find({
      where: [
        {
          status: CallStatus.Ringing,
          updatedAt: LessThanOrEqual(ringingThreshold),
        },
        {
          status: CallStatus.Active,
          updatedAt: LessThanOrEqual(activeThreshold),
        },
      ],
    });
    let reconciled = 0;
    for (const call of stuck) {
      if (await this.reconcileIfRoomGone(call)) reconciled += 1;
    }
    return { scanned: stuck.length, reconciled };
  }

  private async reconcileIfRoomGone(call: Call) {
    const state = call.roomName
      ? await this.media.getRoomState(call.roomName)
      : { exists: false, participantCount: 0 };
    if (state.exists && state.participantCount > 0) return false;
    await this.terminateCall(call.organizationId, call.id, {
      actorUserId: null,
      auditAction: 'call.reconciled',
      reasonFor: () => 'reconciled_stale',
      contextPatch: { reconciled: true },
    });
    return true;
  }

  private async terminateCall(
    organizationId: string,
    callId: string,
    options: {
      actorUserId: string | null;
      ip?: string;
      userAgent?: string;
      auditAction: string;
      reasonFor: (target: CallStatus) => string;
      contextPatch?: Record<string, unknown>;
    },
  ) {
    const result = await this.dataSource.transaction(async (manager) => {
      const call = await manager.getRepository(Call).findOne({
        where: { id: callId, organizationId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!call) throw new NotFoundException('Call not found');
      if (this.stateMachine.isTerminal(call.status)) {
        return {
          call,
          cleanup: false,
          egressId: null as string | null,
          deviceIds: [] as string[],
        };
      }
      const deviceIds = await this.callDeviceRecipients(manager, call);
      const target =
        call.status === CallStatus.Active
          ? CallStatus.Ended
          : CallStatus.Failed;
      this.stateMachine.assertTransition(call.status, target);
      call.status = target;
      call.endedAt = new Date();
      call.endReason = options.reasonFor(target);
      if (options.contextPatch) {
        call.context = { ...call.context, ...options.contextPatch };
      }
      await manager.getRepository(Call).save(call);
      await manager
        .getRepository(CallParticipant)
        .update(
          { callId, organizationId, leftAt: IsNull() },
          { leftAt: call.endedAt },
        );
      await this.closeOutstandingInvitees(manager, call, call.endedAt);
      const job = await manager.getRepository(RecordingJob).findOne({
        where: { callId, organizationId },
      });
      return {
        call,
        cleanup: true,
        egressId: job?.egressId ?? null,
        deviceIds,
      };
    });

    if (result.cleanup) {
      await this.publishCallEnded(result.call, result.deviceIds);
      await this.settleTerminationCleanup(result.call, result.egressId);
      await this.audit.record({
        organizationId,
        actorUserId: options.actorUserId,
        action: options.auditAction,
        targetType: 'call',
        targetId: callId,
        ip: options.ip,
        userAgent: options.userAgent,
        context: { status: result.call.status, reason: result.call.endReason },
      });
    }
    return result.call;
  }

  private async callDeviceRecipients(manager: EntityManager, call: Call) {
    const [invitations, participants] = await Promise.all([
      manager.getRepository(CallInvitation).find({
        where: { callId: call.id, organizationId: call.organizationId },
        select: { invitedDeviceId: true },
      }),
      manager.getRepository(CallParticipant).find({
        where: { callId: call.id, organizationId: call.organizationId },
        select: { deviceId: true },
      }),
    ]);
    return [
      ...new Set(
        [
          call.initiatedByDeviceId,
          ...invitations.map((invitation) => invitation.invitedDeviceId),
          ...participants.map((participant) => participant.deviceId),
        ].filter((deviceId): deviceId is string => Boolean(deviceId)),
      ),
    ];
  }

  private async publishCallEnded(call: Call, deviceIds: string[]) {
    const results = await Promise.allSettled(
      deviceIds.map((deviceId) =>
        Promise.resolve().then(() =>
          this.gateway.publishDeviceEvent(
            deviceId,
            call.organizationId,
            'call.ended',
            {
              callId: call.id,
              status: call.status,
              endReason: call.endReason,
              endedAt: call.endedAt?.toISOString() ?? new Date().toISOString(),
            },
          ),
        ),
      ),
    );
    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        this.logger.warn(
          `call.ended fanout failed for call ${call.id}, device ${deviceIds[index]}: ${this.errorMessage(result.reason)}`,
        );
      }
    });
  }

  private async settleTerminationCleanup(call: Call, egressId: string | null) {
    const tasks: Array<{ label: string; run: () => Promise<unknown> }> = [
      {
        label: 'control grants',
        run: () =>
          this.controls.closeForCall(
            call.organizationId,
            call.id,
            call.endReason ?? 'call_ended',
          ),
      },
    ];
    if (egressId) {
      tasks.push({
        label: 'recording',
        run: () => this.media.stopRecording(egressId),
      });
    }
    if (call.roomName) {
      tasks.push({
        label: 'media room',
        run: () => this.media.endRoom(call.roomName!),
      });
    }
    const results = await Promise.allSettled(
      tasks.map((task) => Promise.resolve().then(task.run)),
    );
    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        this.logger.warn(
          `Call ${call.id} ${tasks[index].label} cleanup failed: ${this.errorMessage(result.reason)}`,
        );
      }
    });
  }

  private errorMessage(error: unknown) {
    return error instanceof Error ? error.message : String(error);
  }

  async get(
    organizationId: string,
    id: string,
    user: AuthenticatedUser,
    actor: ActorContext,
  ) {
    const call = await this.calls.findOne({ where: { id, organizationId } });
    if (!call) throw new NotFoundException('Call not found');
    await this.audit.record({
      organizationId,
      actorUserId: actor.id,
      action: 'call.view',
      targetType: 'call',
      targetId: call.id,
      ip: actor.ip,
      userAgent: actor.userAgent,
    });
    return (await this.withJoinability(organizationId, [call], user))[0];
  }

  async listParticipants(organizationId: string, callId: string) {
    await this.assertCall(organizationId, callId);
    const participants = await this.participants.find({
      where: { organizationId, callId },
      order: { joinedAt: 'ASC', createdAt: 'ASC' },
    });
    const userIds = [
      ...new Set(participants.map((item) => item.userId).filter(Boolean)),
    ] as string[];
    const users = userIds.length
      ? await this.dataSource.getRepository(User).find({
          where: { organizationId, id: In(userIds) },
          withDeleted: true,
        })
      : [];
    const deviceIds = [
      ...new Set(participants.map((item) => item.deviceId).filter(Boolean)),
    ] as string[];
    const contactIds = [
      ...new Set(participants.map((item) => item.contactId).filter(Boolean)),
    ] as string[];
    const [devices, contacts] = await Promise.all([
      deviceIds.length
        ? this.dataSource.getRepository(Device).find({
            where: { organizationId, id: In(deviceIds) },
            withDeleted: true,
          })
        : [],
      contactIds.length
        ? this.dataSource.getRepository(Contact).find({
            where: { organizationId, id: In(contactIds) },
            withDeleted: true,
          })
        : [],
    ]);
    const byId = new Map(users.map((user) => [user.id, user]));
    const devicesById = new Map(devices.map((device) => [device.id, device]));
    const contactsById = new Map(
      contacts.map((contact) => [contact.id, contact]),
    );
    return participants.map((participant) => {
      const user = participant.userId
        ? byId.get(participant.userId)
        : undefined;
      return {
        ...participant,
        displayName: participant.displayNameSnapshot
          ? participant.displayNameSnapshot
          : user
            ? `${user.firstName} ${user.lastName}`
            : participant.deviceId && devicesById.has(participant.deviceId)
              ? devicesById.get(participant.deviceId)!.label
              : participant.contactId && contactsById.has(participant.contactId)
                ? contactsById.get(participant.contactId)!.displayName
                : (participant.mediaIdentity ?? 'Unknown participant'),
        endpointLabel:
          participant.endpointLabelSnapshot ??
          (participant.participantType === ParticipantType.User
            ? 'Portal'
            : participant.deviceId && devicesById.has(participant.deviceId)
              ? devicesById.get(participant.deviceId)!.label
              : null),
      };
    });
  }

  async listAssets(organizationId: string, callId: string) {
    await this.assertCall(organizationId, callId);
    return this.assets.find({
      where: { organizationId, callId },
      order: { capturedAt: 'DESC', createdAt: 'DESC' },
    });
  }

  async createScreenshot(
    organizationId: string,
    callId: string,
    actor: ActorContext,
  ) {
    const call = await this.assertCall(organizationId, callId);
    if (call.status !== CallStatus.Active) {
      throw new ConflictException('Screenshots require an active call');
    }
    if (call.recordingMode !== RecordingMode.Screenshots) {
      throw new ConflictException(
        'Screenshot capture is not enabled for this call',
      );
    }
    const activeParticipant = await this.participants.exists({
      where: {
        organizationId,
        callId,
        userId: actor.id,
        leftAt: IsNull(),
      },
    });
    if (!activeParticipant) {
      throw new ForbiddenException(
        'Only an active call participant can capture a screenshot',
      );
    }
    const asset = await this.assets.save(
      this.assets.create({
        organizationId,
        callId,
        type: AssetType.Screenshot,
        provider: 'cloudinary',
        providerAssetId: null,
        publicId: null,
        resourceType: AssetResourceType.Image,
        deliveryType: 'authenticated',
        version: null,
        format: null,
        contentType: null,
        sizeBytes: null,
        capturedByUserId: actor.id,
        capturedAt: null,
        status: AssetStatus.Pending,
        metadata: await this.captureMetadata(organizationId, callId, actor.id),
      }),
    );
    try {
      const upload = this.assetProvider.createSignedUpload({
        organizationId,
        callId,
        assetId: asset.id,
        resourceType: AssetResourceType.Image,
      });
      asset.publicId = upload.publicId;
      await this.assets.save(asset);
      await this.audit.record({
        organizationId,
        actorUserId: actor.id,
        action: 'asset.capture.requested',
        targetType: 'callAsset',
        targetId: asset.id,
        context: { callId, type: AssetType.Screenshot },
      });
      return { asset, upload };
    } catch (error) {
      asset.status = AssetStatus.Failed;
      asset.metadata = { failureCode: 'upload_signing_failed' };
      await this.assets.save(asset);
      throw error;
    }
  }

  async completeScreenshot(
    organizationId: string,
    callId: string,
    assetId: string,
    input: CompleteScreenshotDto,
    actor: ActorContext,
  ) {
    const asset = await this.assets.findOne({
      where: { id: assetId, callId, organizationId },
    });
    if (!asset || asset.type !== AssetType.Screenshot) {
      throw new NotFoundException('Screenshot asset not found');
    }
    if (asset.capturedByUserId !== actor.id) {
      throw new ForbiddenException(
        'Only the participant who requested the screenshot can finalize it',
      );
    }
    if (asset.status === AssetStatus.Ready) {
      if (
        asset.providerAssetId === input.providerAssetId &&
        asset.publicId === input.publicId
      ) {
        return asset;
      }
      throw new ConflictException('Screenshot was already finalized');
    }
    if (asset.status !== AssetStatus.Pending || !asset.publicId) {
      throw new ConflictException('Screenshot is not pending finalization');
    }

    const expectedContentType = ALLOWED_SCREENSHOT_FORMATS.get(
      input.format.toLowerCase(),
    );
    const maxBytes = this.config.get<number>(
      'SCREENSHOT_MAX_BYTES',
      10_485_760,
    );
    const valid =
      input.publicId === asset.publicId &&
      input.resourceType === AssetResourceType.Image &&
      input.deliveryType === 'authenticated' &&
      Boolean(expectedContentType) &&
      input.contentType === expectedContentType &&
      input.bytes <= maxBytes &&
      this.assetProvider.verifyUploadResult({
        assetId: input.providerAssetId,
        publicId: input.publicId,
        version: input.version,
        signature: input.signature,
        resourceType: input.resourceType,
        format: input.format,
        bytes: input.bytes,
      });
    if (!valid) {
      asset.status = AssetStatus.Failed;
      asset.metadata = { failureCode: 'upload_verification_failed' };
      await this.assets.save(asset);
      await this.audit.record({
        organizationId,
        actorUserId: actor.id,
        action: 'asset.capture.failed',
        targetType: 'callAsset',
        targetId: asset.id,
        context: { callId, reason: 'verification' },
      });
      throw new BadRequestException('Screenshot upload verification failed');
    }

    asset.providerAssetId = input.providerAssetId;
    asset.version = String(input.version);
    asset.format = input.format.toLowerCase();
    asset.contentType = input.contentType;
    asset.sizeBytes = String(input.bytes);
    asset.capturedAt = new Date();
    asset.status = AssetStatus.Ready;
    asset.metadata = {};
    const saved = await this.assets.save(asset);
    await this.audit.record({
      organizationId,
      actorUserId: actor.id,
      action: 'asset.capture.finalized',
      targetType: 'callAsset',
      targetId: asset.id,
      context: { callId, bytes: input.bytes, format: asset.format },
    });
    return saved;
  }

  async processWebhook(rawBody: Buffer, authorization?: string) {
    let event: VerifiedMediaWebhookEvent;
    try {
      event = await this.media.verifyWebhook(rawBody, authorization);
    } catch {
      throw new UnauthorizedException('Invalid media webhook signature');
    }

    const outcome = await this.dataSource.transaction(async (manager) => {
      const call = await manager.getRepository(Call).findOne({
        where: { roomName: event.roomName },
        lock: { mode: 'pessimistic_write' },
      });
      const insertion = await manager
        .createQueryBuilder()
        .insert()
        .into(MediaWebhookEvent)
        .values({
          id: event.eventId,
          organizationId: call?.organizationId ?? null,
          callId: call?.id ?? null,
          eventType: event.type,
          outcome: call ? 'processed' : 'ignored_unknown_room',
        })
        .orIgnore()
        .returning(['id'])
        .execute();
      if (!Array.isArray(insertion.raw) || insertion.raw.length === 0) {
        return { duplicate: true, startRecording: false, endRoom: false };
      }
      if (!call)
        return { duplicate: false, startRecording: false, endRoom: false };

      let startRecording = false;
      let endRoom = false;
      if (
        event.type === 'participant_joined' ||
        event.type === 'participant_left' ||
        event.type === 'participant_connection_aborted'
      ) {
        const result = await this.applyParticipantEvent(manager, call, event);
        startRecording = result.startRecording;
        endRoom = result.endRoom;
      } else if (event.type === 'room_finished') {
        await this.applyRoomFinished(manager, call, event.occurredAt);
      } else if (event.type.startsWith('egress_')) {
        await this.applyEgressEvent(manager, call, event);
      }
      return { duplicate: false, startRecording, endRoom, callId: call.id };
    });

    if (outcome.startRecording && outcome.callId) {
      await this.ensureRecordingStarted(outcome.callId);
    }
    if (outcome.endRoom && outcome.callId) {
      await this.cleanupMediaAfterLastParticipant(outcome.callId);
    }
    if (outcome.callId && event.type === 'room_finished') {
      const call = await this.calls.findOne({ where: { id: outcome.callId } });
      if (call)
        await this.controls.closeForCall(
          call.organizationId,
          call.id,
          'call_ended',
        );
    }
    if (
      outcome.callId &&
      event.participant &&
      event.type !== 'participant_joined'
    ) {
      const principal = this.principalFromIdentity(event.participant.identity);
      const call =
        principal?.type === 'device'
          ? await this.calls.findOne({ where: { id: outcome.callId } })
          : null;
      if (call && principal?.type === 'device') {
        await this.controls.closeForDeviceInCall(
          call.organizationId,
          call.id,
          principal.id,
          'device_left',
        );
      }
    }
    return { accepted: true, duplicate: outcome.duplicate };
  }

  async ensureRecordingStarted(callId: string) {
    const prepared = await this.dataSource.transaction(async (manager) => {
      const call = await manager.getRepository(Call).findOne({
        where: { id: callId },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !call ||
        call.status !== CallStatus.Active ||
        call.recordingMode !== RecordingMode.Full ||
        !call.consentAcknowledged ||
        !call.roomName
      ) {
        return null;
      }
      const existing = await manager.getRepository(RecordingJob).findOne({
        where: { callId },
      });
      if (existing) return null;
      const assetRepository = manager.getRepository(CallAsset);
      const asset = await assetRepository.save(
        assetRepository.create({
          organizationId: call.organizationId,
          callId: call.id,
          type: AssetType.Recording,
          provider: 'cloudinary',
          providerAssetId: null,
          publicId: null,
          resourceType: AssetResourceType.Video,
          deliveryType: 'authenticated',
          version: null,
          format: null,
          contentType: null,
          sizeBytes: null,
          capturedByUserId: call.initiatedByUserId,
          capturedAt: call.startedAt,
          status: AssetStatus.Pending,
          metadata: { ingestionState: 'starting' },
        }),
      );
      const jobRepository = manager.getRepository(RecordingJob);
      const job = await jobRepository.save(
        jobRepository.create({
          organizationId: call.organizationId,
          callId: call.id,
          assetId: asset.id,
          egressId: null,
          status: RecordingJobStatus.Starting,
          attempts: 0,
          nextAttemptAt: null,
          lastError: null,
          completedAt: null,
        }),
      );
      return { call, asset, job };
    });
    if (!prepared) return;

    try {
      const result = await this.media.startRecording(prepared.call.roomName!, {
        assetId: prepared.asset.id,
        mode: prepared.call.mode,
      });
      prepared.job.egressId = result.egressId;
      prepared.job.status = RecordingJobStatus.Recording;
      prepared.asset.metadata = {
        egressId: result.egressId,
        ingestionState: 'recording',
      };
      await this.dataSource.transaction(async (manager) => {
        await manager.getRepository(RecordingJob).save(prepared.job);
        await manager.getRepository(CallAsset).save(prepared.asset);
      });
    } catch (error) {
      prepared.job.status = RecordingJobStatus.Retry;
      prepared.job.attempts = 1;
      prepared.job.nextAttemptAt = new Date(Date.now() + 5000);
      prepared.job.lastError = this.safeError(error);
      prepared.asset.metadata = {
        ingestionState: 'recording_start_retry',
        failureCode: 'provider_start_failed',
      };
      await this.dataSource.transaction(async (manager) => {
        await manager.getRepository(RecordingJob).save(prepared.job);
        await manager.getRepository(CallAsset).save(prepared.asset);
      });
    }
  }

  private async applyParticipantEvent(
    manager: DataSource['manager'],
    call: Call,
    event: VerifiedMediaWebhookEvent,
  ) {
    const mediaParticipant = event.participant;
    if (!mediaParticipant) return { startRecording: false, endRoom: false };
    const principal = this.principalFromIdentity(mediaParticipant.identity);
    if (!principal) return { startRecording: false, endRoom: false };
    const user =
      principal.type === 'user'
        ? await manager.getRepository(User).findOne({
            where: {
              id: principal.id,
              organizationId: call.organizationId,
              status: UserStatus.Active,
            },
          })
        : null;
    const device =
      principal.type === 'device'
        ? await manager.getRepository(Device).findOne({
            where: { id: principal.id, organizationId: call.organizationId },
          })
        : null;
    const contact = device
      ? await manager.getRepository(Contact).findOne({
          where: {
            id: device.contactId,
            organizationId: call.organizationId,
          },
          withDeleted: true,
        })
      : null;
    if (
      (principal.type === 'user' && !user) ||
      (principal.type === 'device' && !device)
    ) {
      return { startRecording: false, endRoom: false };
    }
    const isHost =
      principal.type === 'user'
        ? call.initiatedByUserId === principal.id
        : call.initiatedByDeviceId === principal.id;
    const invitation = !isHost
      ? await manager.getRepository(CallInvitation).findOne({
          where: {
            callId: call.id,
            organizationId: call.organizationId,
            ...(principal.type === 'user'
              ? { invitedUserId: principal.id }
              : { invitedDeviceId: principal.id }),
            status: In([
              CallInvitationStatus.Invited,
              CallInvitationStatus.Accepted,
            ]),
          },
          relations: { invitee: true },
        })
      : null;
    if (!isHost && !invitation)
      return { startRecording: false, endRoom: false };

    const displayNameSnapshot =
      invitation?.invitee?.displayNameSnapshot ??
      (user
        ? `${user.firstName} ${user.lastName}`
        : (contact?.displayName ?? device?.label ?? null));
    const contactIdSnapshot =
      invitation?.invitee?.contactId ?? contact?.id ?? null;
    const endpointLabelSnapshot =
      principal.type === 'user' ? 'Portal' : (device?.label ?? null);

    const repo = manager.getRepository(CallParticipant);
    let session = await repo.findOne({
      where: { mediaParticipantSid: mediaParticipant.sid },
    });
    if (event.type === 'participant_joined') {
      await repo
        .createQueryBuilder()
        .update()
        .set({ leftAt: event.occurredAt })
        .where('callId = :callId', { callId: call.id })
        .andWhere(
          principal.type === 'user'
            ? 'userId = :principalId'
            : 'deviceId = :principalId',
          { principalId: principal.id },
        )
        .andWhere('leftAt IS NULL')
        .andWhere('mediaParticipantSid != :sid', {
          sid: mediaParticipant.sid,
        })
        .execute();
      if (session) {
        session.joinedAt ??= event.occurredAt;
        session.mediaIdentity = mediaParticipant.identity;
        await repo.save(session);
      } else {
        session = await repo.save({
          organizationId: call.organizationId,
          callId: call.id,
          participantType:
            principal.type === 'user'
              ? ParticipantType.User
              : ParticipantType.Device,
          userId: principal.type === 'user' ? principal.id : null,
          deviceId: principal.type === 'device' ? principal.id : null,
          contactId: contactIdSnapshot,
          displayNameSnapshot,
          endpointLabelSnapshot,
          mediaIdentity: mediaParticipant.identity,
          mediaParticipantSid: mediaParticipant.sid,
          joinedAt: event.occurredAt,
          leftAt: null,
          role: isHost ? ParticipantRole.Host : ParticipantRole.Participant,
        });
      }
      if (!isHost) {
        await this.markInviteeJoined(
          manager,
          call,
          principal.type,
          principal.id,
          event.occurredAt,
        );
      }
      if (!isHost && call.status === CallStatus.Ringing) {
        this.stateMachine.assertTransition(call.status, CallStatus.Active);
        call.status = CallStatus.Active;
        call.startedAt = event.occurredAt;
        await manager.getRepository(Call).save(call);
        return {
          startRecording: call.recordingMode === RecordingMode.Full,
          endRoom: false,
        };
      }
    } else if (session) {
      session.leftAt ??= event.occurredAt;
      await repo.save(session);
    } else {
      await repo.save({
        organizationId: call.organizationId,
        callId: call.id,
        participantType:
          principal.type === 'user'
            ? ParticipantType.User
            : ParticipantType.Device,
        userId: principal.type === 'user' ? principal.id : null,
        deviceId: principal.type === 'device' ? principal.id : null,
        contactId: contactIdSnapshot,
        displayNameSnapshot,
        endpointLabelSnapshot,
        mediaIdentity: mediaParticipant.identity,
        mediaParticipantSid: mediaParticipant.sid,
        joinedAt: null,
        leftAt: event.occurredAt,
        role: isHost ? ParticipantRole.Host : ParticipantRole.Participant,
      });
    }
    // LiveKit sends this when a participant's WebRTC/ICE negotiation itself
    // failed to establish — distinct from a normal join/leave. Recorded on
    // the call so applyRoomFinished can report a specific, actionable
    // endReason instead of the generic "room timed out" one, since this
    // almost always means a network path (not the app) is the problem.
    if (event.type === 'participant_connection_aborted') {
      call.context = { ...call.context, mediaConnectionAborted: true };
      await manager.getRepository(Call).save(call);
    }
    if (
      event.type !== 'participant_joined' &&
      (await this.closeCallIfNoParticipantsRemain(
        manager,
        call,
        event.occurredAt,
      ))
    ) {
      return { startRecording: false, endRoom: true };
    }
    return { startRecording: false, endRoom: false };
  }

  private async closeCallIfNoParticipantsRemain(
    manager: EntityManager,
    call: Call,
    occurredAt: Date,
  ) {
    if (call.status !== CallStatus.Active) return false;
    const connected = await manager.getRepository(CallParticipant).count({
      where: {
        callId: call.id,
        organizationId: call.organizationId,
        leftAt: IsNull(),
      },
    });
    if (connected > 0) return false;
    this.stateMachine.assertTransition(call.status, CallStatus.Ended);
    call.status = CallStatus.Ended;
    call.endedAt = occurredAt;
    call.endReason = 'last_participant_left';
    await manager.getRepository(Call).save(call);
    await this.closeOutstandingInvitees(manager, call, occurredAt);
    return true;
  }

  private async applyRoomFinished(
    manager: DataSource['manager'],
    call: Call,
    occurredAt: Date,
  ) {
    if (!this.stateMachine.isTerminal(call.status)) {
      const target =
        call.status === CallStatus.Active
          ? CallStatus.Ended
          : CallStatus.Failed;
      this.stateMachine.assertTransition(call.status, target);
      call.status = target;
      call.endedAt = occurredAt;
      call.endReason =
        target === CallStatus.Failed && call.context?.mediaConnectionAborted
          ? 'media_connection_aborted'
          : 'media_room_finished';
      await manager.getRepository(Call).save(call);
    }
    await manager.getRepository(CallParticipant).update(
      {
        callId: call.id,
        organizationId: call.organizationId,
        leftAt: IsNull(),
      },
      { leftAt: occurredAt },
    );
    await this.closeOutstandingInvitees(manager, call, occurredAt);
  }

  private async closeOutstandingInvitees(
    manager: EntityManager,
    call: Call,
    occurredAt: Date,
  ) {
    await manager
      .getRepository(CallInvitation)
      .createQueryBuilder()
      .update()
      .set({
        status: CallInvitationStatus.Cancelled,
        respondedAt: occurredAt,
      })
      .where('callId = :callId', { callId: call.id })
      .andWhere('organizationId = :organizationId', {
        organizationId: call.organizationId,
      })
      .andWhere('status IN (:...statuses)', {
        statuses: [CallInvitationStatus.Invited, CallInvitationStatus.Accepted],
      })
      .andWhere(
        '("inviteeId" IS NULL OR "inviteeId" IN (SELECT "id" FROM "call_invitees" WHERE "status" IN (:...inviteeStatuses)))',
        {
          inviteeStatuses: [
            CallInviteeStatus.Invited,
            CallInviteeStatus.Accepted,
          ],
        },
      )
      .execute();
    await manager.getRepository(CallInvitee).update(
      {
        callId: call.id,
        organizationId: call.organizationId,
        status: In([CallInviteeStatus.Invited, CallInviteeStatus.Accepted]),
      },
      { status: CallInviteeStatus.Cancelled, respondedAt: occurredAt },
    );
  }

  private async applyEgressEvent(
    manager: DataSource['manager'],
    call: Call,
    event: VerifiedMediaWebhookEvent,
  ) {
    if (!event.egress) return;
    const repo = manager.getRepository(RecordingJob);
    const job = await repo.findOne({
      where: { callId: call.id, organizationId: call.organizationId },
    });
    if (!job || (job.egressId && job.egressId !== event.egress.egressId)) {
      return;
    }
    job.egressId ??= event.egress.egressId;
    if (event.type === 'egress_ended') {
      if (event.egress.status === 'complete') {
        job.status = RecordingJobStatus.Ready;
        job.nextAttemptAt = new Date();
        job.lastError = null;
      } else if (call.status === CallStatus.Active) {
        job.status = RecordingJobStatus.Retry;
        job.egressId = null;
        job.nextAttemptAt = new Date(Date.now() + 5000);
        job.lastError = event.egress.error?.slice(0, 500) ?? 'Egress failed';
      } else {
        job.status = RecordingJobStatus.Failed;
        job.lastError = event.egress.error?.slice(0, 500) ?? 'Egress failed';
        await manager.getRepository(CallAsset).update(job.assetId, {
          status: AssetStatus.Failed,
          metadata: { failureCode: 'egress_failed' },
        });
      }
    } else {
      job.status = RecordingJobStatus.Recording;
    }
    await repo.save(job);
  }

  private async issueConnection(
    call: Call,
    user: AuthenticatedUser,
    role: 'host' | 'participant',
  ) {
    if (!call.roomName) throw new ConflictException('Call room is unavailable');
    return this.media.issueToken({
      roomName: call.roomName,
      identity: `user:${user.id}`,
      name: `${user.firstName} ${user.lastName}`,
      role,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });
  }

  private async issueDeviceConnection(
    call: Call,
    device: AuthenticatedDevice,
    role: 'host' | 'participant',
  ) {
    if (!call.roomName) throw new ConflictException('Call room is unavailable');
    return this.media.issueToken({
      roomName: call.roomName,
      identity: `device:${device.id}`,
      name: device.label,
      role,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
    });
  }

  private async simulateFakeJoin(call: Call, user: AuthenticatedUser) {
    if (this.media.kind !== 'fake' || !call.roomName) return;
    const suffix = randomUUID();
    await this.processWebhook(
      Buffer.from(
        JSON.stringify({
          eventId: `fake-connect-${suffix}`,
          type: 'participant_joined',
          roomName: call.roomName,
          occurredAt: new Date().toISOString(),
          participant: {
            identity: `user:${user.id}`,
            sid: `PA_fake_${suffix}`,
            name: `${user.firstName} ${user.lastName}`,
          },
        }),
      ),
      'Bearer fake-media-webhook',
    );
  }

  private async simulateFakeDeviceJoin(
    call: Call,
    device: AuthenticatedDevice,
  ) {
    if (this.media.kind !== 'fake' || !call.roomName) return;
    const suffix = randomUUID();
    await this.processWebhook(
      Buffer.from(
        JSON.stringify({
          eventId: `fake-device-connect-${suffix}`,
          type: 'participant_joined',
          roomName: call.roomName,
          occurredAt: new Date().toISOString(),
          participant: {
            identity: `device:${device.id}`,
            sid: `PA_fake_device_${suffix}`,
            name: device.label,
          },
        }),
      ),
      'Bearer fake-media-webhook',
    );
  }

  /**
   * Also runs organization-wide from the worker's periodic sweep — expiry
   * was previously lazy-only (triggered by a user polling invitations, or
   * joining/responding), so a call whose only invitees are devices could sit
   * Ringing forever past its TTL if no human ever opened the invitation
   * center for that org.
   */
  async sweepExpiredInvitations() {
    await this.expireInvitations();
  }

  private async expireInvitations(organizationId?: string, userId?: string) {
    const now = new Date();
    const invitationBuilder = this.invitations
      .createQueryBuilder()
      .update()
      .set({
        status: CallInvitationStatus.Expired,
        respondedAt: now,
      })
      .where('status IN (:...statuses)', {
        statuses: [CallInvitationStatus.Invited, CallInvitationStatus.Accepted],
      })
      .andWhere('expiresAt <= :now', { now })
      .andWhere(
        `"callId" IN (SELECT "id" FROM "calls" WHERE "status" IN (:...expirableCallStatuses))`,
        {
          expirableCallStatuses: [CallStatus.Ringing, CallStatus.Active],
        },
      )
      .andWhere(
        '("inviteeId" IS NULL OR "inviteeId" IN (SELECT "id" FROM "call_invitees" WHERE "status" IN (:...expirableInviteeStatuses)))',
        {
          expirableInviteeStatuses: [
            CallInviteeStatus.Invited,
            CallInviteeStatus.Accepted,
          ],
        },
      );
    if (organizationId) {
      invitationBuilder.andWhere('organizationId = :organizationId', {
        organizationId,
      });
    }
    if (userId)
      invitationBuilder.andWhere('invitedUserId = :userId', { userId });
    await invitationBuilder.execute();

    const inviteeBuilder = this.invitees
      .createQueryBuilder()
      .update()
      .set({
        status: CallInviteeStatus.Expired,
        respondedAt: now,
      })
      .where('status IN (:...statuses)', {
        statuses: [CallInviteeStatus.Invited, CallInviteeStatus.Accepted],
      })
      .andWhere('expiresAt <= :now', { now });
    if (organizationId) {
      inviteeBuilder.andWhere('organizationId = :organizationId', {
        organizationId,
      });
    }
    await inviteeBuilder.execute();

    const ringingQuery = this.calls
      .createQueryBuilder('call')
      .where('call.status = :status', { status: CallStatus.Ringing });
    if (organizationId) {
      ringingQuery.andWhere('call.organizationId = :organizationId', {
        organizationId,
      });
    }
    const callsWithoutInvitees = await ringingQuery.getMany();
    await Promise.all(
      callsWithoutInvitees.map((call) => this.failWhenNoInviteesRemain(call)),
    );
  }

  private async failWhenNoInviteesRemain(call: Call) {
    const inviteeCount = await this.invitees.count({
      where: { callId: call.id, organizationId: call.organizationId },
    });
    const remaining = inviteeCount
      ? await this.invitees.count({
          where: {
            callId: call.id,
            organizationId: call.organizationId,
            status: In([CallInviteeStatus.Invited, CallInviteeStatus.Accepted]),
          },
        })
      : await this.invitations
          .createQueryBuilder('invitation')
          .where('invitation.callId = :callId', { callId: call.id })
          .andWhere('invitation.organizationId = :organizationId', {
            organizationId: call.organizationId,
          })
          .andWhere('invitation.status IN (:...statuses)', {
            statuses: [
              CallInvitationStatus.Invited,
              CallInvitationStatus.Accepted,
            ],
          })
          .andWhere(
            '(invitation.invitedUserId IS NOT NULL OR invitation.invitedDeviceId IS NOT NULL)',
          )
          .getCount();
    if (remaining || call.status !== CallStatus.Ringing) return;
    this.stateMachine.assertTransition(call.status, CallStatus.Failed);
    call.status = CallStatus.Failed;
    call.endedAt = new Date();
    call.endReason = 'no_invitees_remaining';
    await this.calls.save(call);
    if (call.roomName) {
      await this.media.endRoom(call.roomName).catch(() => undefined);
    }
    await this.audit.record({
      organizationId: call.organizationId,
      actorUserId: null,
      action: 'call.failed',
      targetType: 'call',
      targetId: call.id,
      context: { reason: 'no_invitees_remaining' },
    });
  }

  private async cleanupMediaAfterLastParticipant(callId: string) {
    const [call, job] = await Promise.all([
      this.calls.findOne({ where: { id: callId } }),
      this.recordingJobs.findOne({ where: { callId } }),
    ]);
    if (!call) return;
    if (job?.egressId) {
      await this.media.stopRecording(job.egressId).catch(() => undefined);
    }
    if (call.roomName) {
      await this.media.endRoom(call.roomName).catch(() => undefined);
    }
    await this.audit.record({
      organizationId: call.organizationId,
      actorUserId: null,
      action: 'call.end.media_empty',
      targetType: 'call',
      targetId: call.id,
      context: { reason: 'last_participant_left' },
    });
  }

  private async failCallSetup(callId: string, organizationId: string) {
    await this.dataSource.transaction(async (manager) => {
      const call = await manager.getRepository(Call).findOne({
        where: { id: callId, organizationId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!call || this.stateMachine.isTerminal(call.status)) return;
      this.stateMachine.assertTransition(call.status, CallStatus.Failed);
      call.status = CallStatus.Failed;
      call.endedAt = new Date();
      call.endReason = 'provider_setup_failed';
      await manager.getRepository(Call).save(call);
      await manager.getRepository(CallInvitation).update(
        { callId, organizationId },
        {
          status: CallInvitationStatus.Cancelled,
          respondedAt: call.endedAt,
        },
      );
      await manager.getRepository(CallInvitee).update(
        { callId, organizationId },
        {
          status: CallInviteeStatus.Cancelled,
          respondedAt: call.endedAt,
        },
      );
    });
  }

  private async assertCall(organizationId: string, id: string) {
    const call = await this.calls.findOne({ where: { id, organizationId } });
    if (!call) throw new NotFoundException('Call not found');
    return call;
  }

  private async assertUserMayJoinCall(
    organizationId: string,
    callId: string,
    userId: string,
  ) {
    await this.expireInvitations(organizationId, userId);
    const call = await this.calls.findOne({
      where: { id: callId, organizationId },
    });
    if (!call) throw new NotFoundException('Switch target not found');
    if (![CallStatus.Ringing, CallStatus.Active].includes(call.status)) {
      throw new ConflictException('Switch target is no longer available');
    }
    if (call.initiatedByUserId === userId) return call;
    const invitation = await this.invitations.findOne({
      where: {
        organizationId,
        callId,
        invitedUserId: userId,
        status: In([
          CallInvitationStatus.Invited,
          CallInvitationStatus.Accepted,
        ]),
      },
    });
    if (!invitation) {
      throw new ForbiddenException('No invitation for the switch target');
    }
    return call;
  }

  private principalFromIdentity(
    identity: string,
  ): { type: 'user'; id: string } | { type: 'device'; id: string } | null {
    const match =
      /^(user|device):([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(
        identity,
      );
    return match
      ? { type: match[1].toLowerCase() as 'user' | 'device', id: match[2] }
      : null;
  }

  private async saveResolvedInvitees(
    manager: EntityManager,
    organizationId: string,
    callId: string,
    targets: ResolvedConsultationTargets,
    expiresAt: Date,
  ) {
    const inviteeRepository = manager.getRepository(CallInvitee);
    const invitationRepository = manager.getRepository(CallInvitation);
    for (const target of targets.invitees) {
      const invitee = await inviteeRepository.save(
        inviteeRepository.create({
          organizationId,
          callId,
          identityKey: target.identityKey,
          userId: target.userId,
          contactId: target.contactId,
          displayNameSnapshot: target.displayName,
          status: CallInviteeStatus.Invited,
          expiresAt,
          respondedAt: null,
          joinedAt: null,
        }),
      );
      await invitationRepository.save(
        target.routes.map((route) =>
          invitationRepository.create({
            organizationId,
            callId,
            inviteeId: invitee.id,
            invitedUserId: route.type === 'user' ? route.id : null,
            invitedDeviceId: route.type === 'device' ? route.id : null,
            invitedContactId: null,
            status: CallInvitationStatus.Invited,
            expiresAt,
            respondedAt: null,
          }),
        ),
      );
    }
  }

  private async acceptDelivery(invitation: CallInvitation, joined: boolean) {
    if (!invitation.inviteeId) return;
    const now = new Date();
    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(CallInvitee).update(invitation.inviteeId!, {
        status: joined ? CallInviteeStatus.Joined : CallInviteeStatus.Accepted,
        respondedAt: now,
        joinedAt: joined ? now : undefined,
      });
      await manager
        .getRepository(CallInvitation)
        .createQueryBuilder()
        .update()
        .set({
          status: CallInvitationStatus.Superseded,
          respondedAt: now,
        })
        .where('inviteeId = :inviteeId', { inviteeId: invitation.inviteeId })
        .andWhere('id != :invitationId', { invitationId: invitation.id })
        .andWhere('status IN (:...statuses)', {
          statuses: [
            CallInvitationStatus.Invited,
            CallInvitationStatus.Accepted,
          ],
        })
        .execute();
    });
  }

  private async declineDelivery(invitation: CallInvitation) {
    if (!invitation.inviteeId) return;
    const remaining = await this.invitations
      .createQueryBuilder('invitation')
      .where('invitation.inviteeId = :inviteeId', {
        inviteeId: invitation.inviteeId,
      })
      .andWhere('invitation.id != :invitationId', {
        invitationId: invitation.id,
      })
      .andWhere('invitation.status IN (:...statuses)', {
        statuses: [CallInvitationStatus.Invited, CallInvitationStatus.Accepted],
      })
      .getCount();
    if (remaining === 0) {
      await this.invitees.update(invitation.inviteeId, {
        status: CallInviteeStatus.Declined,
        respondedAt: invitation.respondedAt ?? new Date(),
      });
    }
  }

  private async markInviteeJoined(
    manager: EntityManager,
    call: Call,
    principalType: 'user' | 'device',
    principalId: string,
    joinedAt: Date,
  ) {
    const invitation = await manager.getRepository(CallInvitation).findOne({
      where: {
        callId: call.id,
        organizationId: call.organizationId,
        ...(principalType === 'user'
          ? { invitedUserId: principalId }
          : { invitedDeviceId: principalId }),
      },
    });
    if (!invitation?.inviteeId) return;
    invitation.status = CallInvitationStatus.Accepted;
    invitation.respondedAt ??= joinedAt;
    await manager.getRepository(CallInvitation).save(invitation);
    await manager.getRepository(CallInvitee).update(invitation.inviteeId, {
      status: CallInviteeStatus.Joined,
      respondedAt: invitation.respondedAt,
      joinedAt,
    });
    await manager
      .getRepository(CallInvitation)
      .createQueryBuilder()
      .update()
      .set({
        status: CallInvitationStatus.Superseded,
        respondedAt: joinedAt,
      })
      .where('inviteeId = :inviteeId', { inviteeId: invitation.inviteeId })
      .andWhere('id != :invitationId', { invitationId: invitation.id })
      .andWhere('status IN (:...statuses)', {
        statuses: [CallInvitationStatus.Invited, CallInvitationStatus.Accepted],
      })
      .execute();
  }

  private async withJoinability(
    organizationId: string,
    calls: Call[],
    user: AuthenticatedUser,
  ) {
    if (calls.length === 0) return [];
    const joinableState = new Set([CallStatus.Ringing, CallStatus.Active]);
    const invitations = user.permissions.includes('call.join')
      ? await this.invitations.find({
          where: {
            organizationId,
            callId: In(calls.map((call) => call.id)),
            invitedUserId: user.id,
            status: In([
              CallInvitationStatus.Invited,
              CallInvitationStatus.Accepted,
            ]),
          },
        })
      : [];
    const invitedCallIds = new Set(
      invitations.map((invitation) => invitation.callId),
    );
    return calls.map((call) => {
      const authorized =
        user.permissions.includes('call.join') &&
        (call.initiatedByUserId === user.id || invitedCallIds.has(call.id));
      const canJoin = authorized && joinableState.has(call.status);
      return {
        ...call,
        joinability: {
          canJoin,
          action: canJoin
            ? call.status === CallStatus.Active
              ? ('rejoin' as const)
              : ('join' as const)
            : ('none' as const),
          role: canJoin
            ? call.initiatedByUserId === user.id
              ? ('host' as const)
              : ('participant' as const)
            : null,
        },
      };
    });
  }

  private async onlineDeviceIds(deviceIds: string[]) {
    if (!deviceIds.length) return [];
    // Ringing a device the system already knows is offline can never be
    // answered — it only leaves a Ringing call waiting out its full TTL for
    // no reason. The invitation/invitee rows are still created normally so
    // the device sees it if it reconnects before expiry; only the push is
    // skipped.
    const online = await this.dataSource.getRepository(Device).find({
      where: { id: In(deviceIds), status: DeviceStatus.Online },
      select: ['id'],
    });
    return online.map((device) => device.id);
  }

  private async publishRings(
    call: Call,
    deviceIds: string[],
    callerUserId: string | null,
    callerName: string,
  ) {
    for (const deviceId of deviceIds) {
      await this.gateway.publishDeviceEvent(
        deviceId,
        call.organizationId,
        'call.ring',
        {
          callId: call.id,
          callerUserId,
          callerDeviceId: call.initiatedByDeviceId,
          callerName,
          agenda: call.agenda?.trim() || 'Agenda not recorded',
          mode: call.mode,
          recordingMode: call.recordingMode,
          expiresInSeconds: this.config.get<number>(
            'CALL_INVITATION_TTL_SECONDS',
            900,
          ),
        },
      );
    }
  }

  private async captureMetadata(
    organizationId: string,
    callId: string,
    requesterUserId: string,
  ) {
    const grant = await this.dataSource.getRepository(ControlGrant).findOne({
      where: {
        organizationId,
        callId,
        holderUserId: requesterUserId,
        status: In([ControlGrantStatus.Granted, ControlGrantStatus.Active]),
        releasedAt: IsNull(),
      },
      order: { grantedAt: 'DESC' },
    });
    return grant
      ? {
          captureSourceDeviceId: grant.deviceId,
          requestedByUserId: requesterUserId,
          controlGrantId: grant.id,
        }
      : {};
  }

  private safeError(error: unknown) {
    return (error instanceof Error ? error.message : 'Provider failure').slice(
      0,
      500,
    );
  }
}
