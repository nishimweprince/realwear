import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createReadStream } from 'node:fs';
import { mkdir, stat, unlink } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import {
  DataSource,
  In,
  IsNull,
  LessThanOrEqual,
  MoreThan,
  Repository,
} from 'typeorm';
import { ASSET_PROVIDER, type AssetProvider } from '../assets/asset-provider';
import { AuditService } from '../audit/audit.service';
import {
  AssetResourceType,
  AssetStatus,
  AssetType,
  Call,
  CallAsset,
  CallStatus,
  RecordingJob,
  RecordingJobStatus,
  Device,
  DeviceCredential,
  DeviceSession,
} from '../database/entities';
import { resolveDeviceStatus } from '../devices/device-state-machine';
import { CallsService } from '../calls/calls.service';
import { ControlGrantsService } from '../calls/control-grants.service';
import { MEDIA_PROVIDER, type MediaProvider } from '../media/media-provider';
import { PlatformPurgeService } from '../platform/platform-purge.service';

@Injectable()
export class JobsService {
  private readonly stagingDirectory: string;
  private readonly chunkSize: number;
  private readonly maxAttempts: number;
  private readonly maxUploadBytes: number;
  private readonly deviceOfflineAfterMs: number;
  private readonly stuckRecordingAfterMs = 15 * 60_000;
  private readonly stuckScreenshotAfterMs = 10 * 60_000;

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(RecordingJob)
    private readonly jobs: Repository<RecordingJob>,
    @InjectRepository(CallAsset)
    private readonly assets: Repository<CallAsset>,
    @Inject(ASSET_PROVIDER) private readonly provider: AssetProvider,
    @Inject(MEDIA_PROVIDER) private readonly media: MediaProvider,
    private readonly audit: AuditService,
    @InjectRepository(DeviceSession)
    private readonly deviceSessions: Repository<DeviceSession>,
    @InjectRepository(Device)
    private readonly devices: Repository<Device>,
    @InjectRepository(DeviceCredential)
    private readonly deviceCredentials: Repository<DeviceCredential>,
    private readonly controls: ControlGrantsService,
    private readonly platformPurges: PlatformPurgeService,
    private readonly callsService: CallsService,
    config: ConfigService,
  ) {
    this.stagingDirectory = resolve(
      config.get<string>(
        'RECORDING_STAGING_DIR',
        '/var/lib/consultation-recordings',
      ),
    );
    this.chunkSize = config.get<number>(
      'RECORDING_UPLOAD_CHUNK_BYTES',
      20_971_520,
    );
    this.maxAttempts = config.get<number>('RECORDING_MAX_ATTEMPTS', 8);
    this.maxUploadBytes = config.get<number>(
      'CLOUDINARY_MAX_UPLOAD_BYTES',
      104_857_600,
    );
    this.deviceOfflineAfterMs =
      config.get<number>('DEVICE_OFFLINE_AFTER_SECONDS', 90) * 1000;
  }

  processOrganizationPurges(now = new Date()) {
    return this.platformPurges.processDue(now);
  }

  async processDevicePresence(now = new Date()) {
    const threshold = new Date(now.getTime() - this.deviceOfflineAfterMs);
    const stale = await this.deviceSessions.find({
      where: {
        disconnectedAt: IsNull(),
        lastHeartbeatAt: LessThanOrEqual(threshold),
      },
    });
    if (!stale.length) {
      await this.controls.lapseExpired();
      return { staleSessions: 0, devicesMarkedOffline: 0 };
    }
    await this.deviceSessions.update(
      { id: In(stale.map((session) => session.id)) },
      { disconnectedAt: now },
    );
    let devicesMarkedOffline = 0;
    for (const deviceId of new Set(stale.map((session) => session.deviceId))) {
      const hasFresh = await this.deviceSessions.exists({
        where: {
          deviceId,
          disconnectedAt: IsNull(),
          lastHeartbeatAt: MoreThan(threshold),
        },
      });
      if (hasFresh) continue;
      const provisioned = await this.deviceCredentials.exists({
        where: { deviceId },
      });
      const lastSeenAt = stale
        .filter((session) => session.deviceId === deviceId)
        .reduce(
          (latest, session) =>
            session.lastHeartbeatAt > latest ? session.lastHeartbeatAt : latest,
          new Date(0),
        );
      await this.devices.update(deviceId, {
        status: resolveDeviceStatus(provisioned, false),
        lastSeenAt,
      });
      devicesMarkedOffline += 1;
    }
    await this.controls.lapseExpired();
    return { staleSessions: stale.length, devicesMarkedOffline };
  }

  /**
   * Egress can crash (e.g. headless Chrome running out of /dev/shm) after
   * emitting egress_started but before ever emitting egress_ended, leaving a
   * job stuck in Starting/Recording forever with no error surfaced anywhere.
   * Anything untouched this long is treated as failed rather than left as a
   * silent, permanently "pending" placeholder in the asset gallery.
   */
  async sweepStuckRecordingJobs(now = new Date()) {
    const threshold = new Date(now.getTime() - this.stuckRecordingAfterMs);
    const stuck = await this.jobs.find({
      where: {
        status: In([RecordingJobStatus.Starting, RecordingJobStatus.Recording]),
        updatedAt: LessThanOrEqual(threshold),
      },
      relations: { asset: true },
    });
    for (const job of stuck) {
      await this.markFailure(
        { job, asset: job.asset },
        new Error('Recording never finished — the egress process stalled'),
        true,
      );
    }
    return { failed: stuck.length };
  }

  /**
   * Reconciles calls whose status transition depends on a LiveKit webhook
   * that may never arrive (lost delivery, media path unreachable, etc.) —
   * the same class of bug already fixed for recordings by
   * sweepStuckRecordingJobs above.
   */
  async sweepStuckCalls(now = new Date()) {
    return this.callsService.reconcileStaleCalls(now);
  }

  /**
   * Invitation/ringing-call expiry was previously lazy-only, evaluated only
   * when a user happened to poll /calls/invitations or join/respond — a call
   * whose only invitees are devices could sit Ringing forever past its TTL.
   */
  async sweepExpiredInvitations() {
    return this.callsService.sweepExpiredInvitations();
  }

  /**
   * A screenshot asset stays Pending from createScreenshot until the client
   * calls completeScreenshot — if that never happens (dropped upload, closed
   * tab), the asset is otherwise invisible to both the gallery and
   * processRetention (which only targets Ready assets).
   */
  async sweepStuckScreenshots(now = new Date()) {
    const threshold = new Date(now.getTime() - this.stuckScreenshotAfterMs);
    const stuck = await this.assets.find({
      where: {
        type: AssetType.Screenshot,
        status: AssetStatus.Pending,
        updatedAt: LessThanOrEqual(threshold),
      },
    });
    for (const asset of stuck) {
      asset.status = AssetStatus.Failed;
      asset.metadata = {
        ...asset.metadata,
        failureCode: 'screenshot_never_finalized',
      };
      await this.assets.save(asset);
      await this.audit.record({
        organizationId: asset.organizationId,
        actorUserId: null,
        action: 'asset.capture.abandoned',
        targetType: 'callAsset',
        targetId: asset.id,
        context: { failureCode: 'screenshot_never_finalized' },
      });
    }
    return { failed: stuck.length };
  }

  async processDueRecordingJobs(limit = 5) {
    await mkdir(this.stagingDirectory, { recursive: true });
    const due = await this.jobs.find({
      where: [
        {
          status: RecordingJobStatus.Ready,
          nextAttemptAt: LessThanOrEqual(new Date()),
        },
        {
          status: RecordingJobStatus.Retry,
          nextAttemptAt: LessThanOrEqual(new Date()),
        },
      ],
      order: { nextAttemptAt: 'ASC', createdAt: 'ASC' },
      take: limit,
    });
    for (const job of due) {
      await this.processRecordingJob(job.id);
    }
    return due.length;
  }

  async processRecordingJob(jobId: string) {
    const claimed = await this.dataSource.transaction(async (manager) => {
      const job = await manager.getRepository(RecordingJob).findOne({
        where: { id: jobId },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !job ||
        ![RecordingJobStatus.Ready, RecordingJobStatus.Retry].includes(
          job.status,
        ) ||
        (job.nextAttemptAt && job.nextAttemptAt > new Date())
      ) {
        return null;
      }
      job.status = RecordingJobStatus.Processing;
      await manager.getRepository(RecordingJob).save(job);
      const [asset, call] = await Promise.all([
        manager.getRepository(CallAsset).findOne({
          where: {
            id: job.assetId,
            callId: job.callId,
            organizationId: job.organizationId,
          },
        }),
        manager.getRepository(Call).findOne({
          where: { id: job.callId, organizationId: job.organizationId },
        }),
      ]);
      return asset && call ? { job, asset, call } : null;
    });
    if (!claimed) return false;

    if (!claimed.job.egressId) {
      await this.retryRecordingStart(claimed);
      return true;
    }
    await this.ingestRecording(claimed);
    return true;
  }

  async processRetention(now = new Date(), limit = 100) {
    const candidates = await this.assets.find({
      where: { status: AssetStatus.Ready },
      relations: { organization: true, call: true },
      order: { capturedAt: 'ASC', createdAt: 'ASC' },
      take: limit,
    });
    let deleted = 0;
    for (const asset of candidates) {
      const retentionDays = asset.organization.settings.retentionDays;
      const basis = asset.capturedAt ?? asset.createdAt;
      const expiresAt = new Date(
        basis.getTime() + retentionDays * 24 * 60 * 60 * 1000,
      );
      if (expiresAt > now || !asset.providerAssetId) continue;
      // Defensive: a call's media shouldn't be deleted while the call is
      // still non-terminal — becomes meaningful now that the stale-call
      // sweep can resolve calls asynchronously and out of band.
      if (
        asset.call &&
        ![CallStatus.Ended, CallStatus.Failed].includes(asset.call.status)
      ) {
        continue;
      }
      try {
        const outcome = await this.provider.deleteAsset({
          providerAssetId: asset.providerAssetId,
        });
        asset.status = AssetStatus.Deleted;
        asset.metadata = {
          ...asset.metadata,
          deletionOutcome: outcome,
          deletedAt: now.toISOString(),
        };
        await this.assets.save(asset);
        await this.audit.record({
          organizationId: asset.organizationId,
          actorUserId: null,
          action: 'asset.retention.deleted',
          targetType: 'callAsset',
          targetId: asset.id,
          context: { outcome },
        });
        deleted += 1;
      } catch (error) {
        await this.audit.record({
          organizationId: asset.organizationId,
          actorUserId: null,
          action: 'asset.retention.failed',
          targetType: 'callAsset',
          targetId: asset.id,
          context: { failureCode: this.failureCode(error) },
        });
      }
    }
    return { scanned: candidates.length, deleted };
  }

  private async retryRecordingStart(claimed: {
    job: RecordingJob;
    asset: CallAsset;
    call: Call;
  }) {
    if (claimed.call.status !== CallStatus.Active || !claimed.call.roomName) {
      await this.markFailure(
        claimed,
        new Error('Call ended before recording could restart'),
        true,
      );
      return;
    }
    try {
      const result = await this.media.startRecording(claimed.call.roomName, {
        assetId: claimed.asset.id,
        mode: claimed.call.mode,
      });
      claimed.job.egressId = result.egressId;
      claimed.job.status = RecordingJobStatus.Recording;
      claimed.job.nextAttemptAt = null;
      claimed.job.lastError = null;
      claimed.asset.metadata = {
        egressId: result.egressId,
        ingestionState: 'recording',
      };
      await this.dataSource.transaction(async (manager) => {
        await manager.getRepository(RecordingJob).save(claimed.job);
        await manager.getRepository(CallAsset).save(claimed.asset);
      });
    } catch (error) {
      await this.markFailure(claimed, error);
    }
  }

  private async ingestRecording(claimed: {
    job: RecordingJob;
    asset: CallAsset;
    call: Call;
  }) {
    const filePath = this.stagingPath(claimed.asset.id);
    try {
      const file = await stat(filePath);
      if (!file.isFile() || file.size <= 0) {
        throw new Error('Recording staging file is unavailable');
      }
      if (file.size > this.maxUploadBytes) {
        throw new Error(
          `Recording file size ${file.size} exceeds configured upload limit ${this.maxUploadBytes}`,
        );
      }
      const result = await this.provider.uploadChunkedStream(
        createReadStream(filePath),
        {
          organizationId: claimed.job.organizationId,
          callId: claimed.job.callId,
          assetId: claimed.asset.id,
          resourceType: AssetResourceType.Video,
        },
        this.chunkSize,
      );
      const expectedPublicId = `organizations/${claimed.job.organizationId}/calls/${claimed.job.callId}/${claimed.asset.id}`;
      if (
        !result.assetId ||
        result.publicId !== expectedPublicId ||
        result.resourceType !== AssetResourceType.Video ||
        result.format.toLowerCase() !== 'mp4' ||
        result.bytes !== file.size
      ) {
        throw new Error('Recording provider response verification failed');
      }

      claimed.asset.providerAssetId = result.assetId;
      claimed.asset.publicId = result.publicId;
      claimed.asset.version = String(result.version);
      claimed.asset.format = result.format.toLowerCase();
      claimed.asset.contentType = 'video/mp4';
      claimed.asset.sizeBytes = String(result.bytes);
      claimed.asset.status = AssetStatus.Ready;
      claimed.asset.metadata = {
        egressId: claimed.job.egressId,
        ingestionState: 'complete',
      };
      claimed.job.status = RecordingJobStatus.Completed;
      claimed.job.completedAt = new Date();
      claimed.job.nextAttemptAt = null;
      claimed.job.lastError = null;
      await this.dataSource.transaction(async (manager) => {
        await manager.getRepository(CallAsset).save(claimed.asset);
        await manager.getRepository(RecordingJob).save(claimed.job);
      });
      try {
        await unlink(filePath);
      } catch {
        await this.audit.record({
          organizationId: claimed.job.organizationId,
          actorUserId: null,
          action: 'asset.recording.staging_cleanup_failed',
          targetType: 'callAsset',
          targetId: claimed.asset.id,
          context: { failureCode: 'staging_cleanup_failed' },
        });
      }
      await this.audit.record({
        organizationId: claimed.job.organizationId,
        actorUserId: null,
        action: 'asset.recording.ingested',
        targetType: 'callAsset',
        targetId: claimed.asset.id,
        context: { bytes: result.bytes },
      });
    } catch (error) {
      await this.markFailure(
        claimed,
        error,
        this.isPermanentRecordingFailure(error),
      );
    }
  }

  private async markFailure(
    claimed: { job: RecordingJob; asset: CallAsset },
    error: unknown,
    terminal = false,
  ) {
    claimed.job.attempts += 1;
    const exhausted = terminal || claimed.job.attempts >= this.maxAttempts;
    claimed.job.status = exhausted
      ? RecordingJobStatus.Failed
      : RecordingJobStatus.Retry;
    claimed.job.lastError = this.safeError(error);
    claimed.job.nextAttemptAt = exhausted
      ? null
      : new Date(
          Date.now() +
            Math.min(60 * 60_000, 5000 * 2 ** (claimed.job.attempts - 1)),
        );
    claimed.asset.status = exhausted ? AssetStatus.Failed : AssetStatus.Pending;
    claimed.asset.metadata = {
      egressId: claimed.job.egressId,
      ingestionState: exhausted ? 'failed' : 'retry',
      failureCode: this.failureCode(error),
      attempts: claimed.job.attempts,
    };
    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(RecordingJob).save(claimed.job);
      await manager.getRepository(CallAsset).save(claimed.asset);
    });
    await this.audit.record({
      organizationId: claimed.job.organizationId,
      actorUserId: null,
      action: exhausted
        ? 'asset.recording.failed'
        : 'asset.recording.retry_scheduled',
      targetType: 'callAsset',
      targetId: claimed.asset.id,
      context: {
        attempts: claimed.job.attempts,
        failureCode: this.failureCode(error),
      },
    });
  }

  private stagingPath(assetId: string) {
    const path = resolve(this.stagingDirectory, `${assetId}.mp4`);
    if (!path.startsWith(this.stagingDirectory + sep)) {
      throw new Error('Invalid recording staging target');
    }
    return path;
  }

  private safeError(error: unknown) {
    return (error instanceof Error ? error.message : 'Worker failure').slice(
      0,
      500,
    );
  }

  private isPermanentRecordingFailure(error: unknown) {
    const message = this.safeError(error).toLowerCase();
    return (
      message.includes('size too large') ||
      message.includes('upload limit') ||
      message.includes('maximum is')
    );
  }

  private failureCode(error: unknown) {
    const message = this.safeError(error).toLowerCase();
    if (message.includes('staging')) return 'staging_unavailable';
    if (
      message.includes('size too large') ||
      message.includes('upload limit')
    ) {
      return 'provider_file_too_large';
    }
    if (message.includes('verification')) return 'provider_verification_failed';
    if (message.includes('ended')) return 'call_ended';
    return 'provider_operation_failed';
  }
}
