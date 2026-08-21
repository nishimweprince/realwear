import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, In, IsNull, Repository } from 'typeorm';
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
  CallParticipant,
  CallStatus,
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
  InvitationResponse,
} from './dto/call.dto';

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
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Call) private readonly calls: Repository<Call>,
    @InjectRepository(CallParticipant)
    private readonly participants: Repository<CallParticipant>,
    @InjectRepository(CallAsset)
    private readonly assets: Repository<CallAsset>,
    @InjectRepository(CallInvitation)
    private readonly invitations: Repository<CallInvitation>,
    @InjectRepository(RecordingJob)
    private readonly recordingJobs: Repository<RecordingJob>,
    @Inject(MEDIA_PROVIDER) private readonly media: MediaProvider,
    @Inject(ASSET_PROVIDER) private readonly assetProvider: AssetProvider,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly stateMachine: CallStateMachine,
  ) {}

  async create(
    organizationId: string,
    user: AuthenticatedUser,
    input: CreateCallDto,
    actor: ActorContext,
  ) {
    if (input.invitedUserIds.includes(user.id)) {
      throw new BadRequestException('The host cannot invite themselves');
    }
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

    const eligibleUsers = await this.dataSource.getRepository(User).find({
      where: {
        id: In(input.invitedUserIds),
        organizationId,
        status: UserStatus.Active,
      },
    });
    if (eligibleUsers.length !== input.invitedUserIds.length) {
      throw new BadRequestException(
        'Every invited user must be an active member of this organization',
      );
    }

    const expiresAt = new Date(
      Date.now() +
        this.config.get<number>('CALL_INVITATION_TTL_SECONDS', 900) * 1000,
    );
    const call = await this.dataSource.transaction(async (manager) => {
      const callRepository = manager.getRepository(Call);
      const created = await callRepository.save(
        callRepository.create({
          organizationId,
          initiatedByUserId: user.id,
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
      await manager.getRepository(CallInvitation).save(
        input.invitedUserIds.map((invitedUserId) => ({
          organizationId,
          callId: created.id,
          invitedUserId,
          status: CallInvitationStatus.Invited,
          expiresAt,
          respondedAt: null,
        })),
      );
      return created;
    });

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
          invitationCount: input.invitedUserIds.length,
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

  async list(organizationId: string, query: PageQueryDto) {
    const builder = this.calls
      .createQueryBuilder('call')
      .loadRelationCountAndMap('call.participantCount', 'call.participants')
      .loadRelationCountAndMap('call.assetCount', 'call.assets')
      .where('call.organizationId = :organizationId', { organizationId })
      .andWhere('call.deletedAt IS NULL');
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
    return pageResponse(data, total, query);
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
    }
    const connection = await this.issueConnection(
      invitation.call,
      user,
      'participant',
    );
    await this.simulateFakeJoin(invitation.call, user);
    return {
      call:
        (await this.calls.findOne({ where: { id: invitation.call.id } })) ??
        invitation.call,
      connection,
    };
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
    if (invitation.status === CallInvitationStatus.Declined) {
      await this.failWhenNoInviteesRemain(invitation.call);
    }
    return invitation;
  }

  async end(organizationId: string, callId: string, actor: ActorContext) {
    const result = await this.dataSource.transaction(async (manager) => {
      const call = await manager.getRepository(Call).findOne({
        where: { id: callId, organizationId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!call) throw new NotFoundException('Call not found');
      if (this.stateMachine.isTerminal(call.status)) {
        return { call, cleanup: false, egressId: null as string | null };
      }
      const target =
        call.status === CallStatus.Active
          ? CallStatus.Ended
          : CallStatus.Failed;
      this.stateMachine.assertTransition(call.status, target);
      call.status = target;
      call.endedAt = new Date();
      call.endReason =
        target === CallStatus.Ended ? 'host_ended' : 'host_cancelled';
      await manager.getRepository(Call).save(call);
      await manager
        .getRepository(CallParticipant)
        .update(
          { callId, organizationId, leftAt: IsNull() },
          { leftAt: call.endedAt },
        );
      await manager
        .getRepository(CallInvitation)
        .createQueryBuilder()
        .update()
        .set({
          status: CallInvitationStatus.Cancelled,
          respondedAt: call.endedAt,
        })
        .where('callId = :callId', { callId })
        .andWhere('status IN (:...statuses)', {
          statuses: [
            CallInvitationStatus.Invited,
            CallInvitationStatus.Accepted,
          ],
        })
        .execute();
      const job = await manager.getRepository(RecordingJob).findOne({
        where: { callId, organizationId },
      });
      return { call, cleanup: true, egressId: job?.egressId ?? null };
    });

    if (result.cleanup) {
      if (result.egressId) {
        await this.media.stopRecording(result.egressId).catch(() => undefined);
      }
      if (result.call.roomName) {
        await this.media.endRoom(result.call.roomName).catch(() => undefined);
      }
      await this.audit.record({
        organizationId,
        actorUserId: actor.id,
        action: 'call.end',
        targetType: 'call',
        targetId: callId,
        ip: actor.ip,
        userAgent: actor.userAgent,
        context: { status: result.call.status },
      });
    }
    return result.call;
  }

  async get(organizationId: string, id: string, actor: ActorContext) {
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
    return call;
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
    const byId = new Map(users.map((user) => [user.id, user]));
    return participants.map((participant) => {
      const user = participant.userId
        ? byId.get(participant.userId)
        : undefined;
      return {
        ...participant,
        displayName: user
          ? `${user.firstName} ${user.lastName}`
          : (participant.mediaIdentity ?? 'Unknown participant'),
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
        metadata: {},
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
    const userId = this.userIdFromIdentity(mediaParticipant.identity);
    if (!userId) return { startRecording: false, endRoom: false };
    const user = await manager.getRepository(User).findOne({
      where: {
        id: userId,
        organizationId: call.organizationId,
        status: UserStatus.Active,
      },
    });
    if (!user) return { startRecording: false, endRoom: false };
    const isHost = call.initiatedByUserId === user.id;
    if (!isHost) {
      const invited = await manager.getRepository(CallInvitation).exists({
        where: {
          callId: call.id,
          organizationId: call.organizationId,
          invitedUserId: user.id,
          status: In([
            CallInvitationStatus.Invited,
            CallInvitationStatus.Accepted,
          ]),
        },
      });
      if (!invited) return { startRecording: false, endRoom: false };
    }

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
        .andWhere('userId = :userId', { userId: user.id })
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
          participantType: ParticipantType.User,
          userId: user.id,
          deviceId: null,
          contactId: null,
          mediaIdentity: mediaParticipant.identity,
          mediaParticipantSid: mediaParticipant.sid,
          joinedAt: event.occurredAt,
          leftAt: null,
          role: isHost ? ParticipantRole.Host : ParticipantRole.Participant,
        });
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
        participantType: ParticipantType.User,
        userId: user.id,
        deviceId: null,
        contactId: null,
        mediaIdentity: mediaParticipant.identity,
        mediaParticipantSid: mediaParticipant.sid,
        joinedAt: null,
        leftAt: event.occurredAt,
        role: isHost ? ParticipantRole.Host : ParticipantRole.Participant,
      });
    }
    if (
      event.type !== 'participant_joined' &&
      call.status === CallStatus.Active
    ) {
      const connected = await repo.count({
        where: {
          callId: call.id,
          organizationId: call.organizationId,
          leftAt: IsNull(),
        },
      });
      if (connected === 0) {
        this.stateMachine.assertTransition(call.status, CallStatus.Ended);
        call.status = CallStatus.Ended;
        call.endedAt = event.occurredAt;
        call.endReason = 'last_participant_left';
        await manager.getRepository(Call).save(call);
        return { startRecording: false, endRoom: true };
      }
    }
    return { startRecording: false, endRoom: false };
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
      call.endReason = 'media_room_finished';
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

  private async expireInvitations(organizationId: string, userId?: string) {
    const builder = this.invitations
      .createQueryBuilder()
      .update()
      .set({
        status: CallInvitationStatus.Expired,
        respondedAt: new Date(),
      })
      .where('organizationId = :organizationId', { organizationId })
      .andWhere('status IN (:...statuses)', {
        statuses: [CallInvitationStatus.Invited, CallInvitationStatus.Accepted],
      })
      .andWhere('expiresAt <= :now', { now: new Date() });
    builder.andWhere(
      `"callId" IN (SELECT "id" FROM "calls" WHERE "status" = :ringingStatus)`,
      { ringingStatus: CallStatus.Ringing },
    );
    if (userId) builder.andWhere('invitedUserId = :userId', { userId });
    await builder.execute();

    const callsWithoutInvitees = await this.calls
      .createQueryBuilder('call')
      .where('call.organizationId = :organizationId', { organizationId })
      .andWhere('call.status = :status', { status: CallStatus.Ringing })
      .andWhere(
        `NOT EXISTS (
          SELECT 1 FROM call_invitations invitation
          WHERE invitation."callId" = call.id
          AND invitation.status IN ('invited', 'accepted')
        )`,
      )
      .getMany();
    await Promise.all(
      callsWithoutInvitees.map((call) => this.failWhenNoInviteesRemain(call)),
    );
  }

  private async failWhenNoInviteesRemain(call: Call) {
    const remaining = await this.invitations.count({
      where: {
        callId: call.id,
        organizationId: call.organizationId,
        status: In([
          CallInvitationStatus.Invited,
          CallInvitationStatus.Accepted,
        ]),
      },
    });
    if (remaining || call.status !== CallStatus.Ringing) return;
    this.stateMachine.assertTransition(call.status, CallStatus.Failed);
    call.status = CallStatus.Failed;
    call.endedAt = new Date();
    call.endReason = 'no_invitees_remaining';
    await this.calls.save(call);
    if (call.roomName) {
      await this.media.endRoom(call.roomName).catch(() => undefined);
    }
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
    });
  }

  private async assertCall(organizationId: string, id: string) {
    const call = await this.calls.findOne({ where: { id, organizationId } });
    if (!call) throw new NotFoundException('Call not found');
    return call;
  }

  private userIdFromIdentity(identity: string) {
    const match =
      /^user:([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(
        identity,
      );
    return match?.[1] ?? null;
  }

  private safeError(error: unknown) {
    return (error instanceof Error ? error.message : 'Provider failure').slice(
      0,
      500,
    );
  }
}
