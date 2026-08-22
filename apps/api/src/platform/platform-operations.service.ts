import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import {
  AssetStatus,
  Call,
  CallAsset,
  Organization,
  OrganizationPurgeStatus,
  OrganizationStatus,
  PlatformUser,
  PlatformUserStatus,
  RecordingJob,
  RecordingJobStatus,
} from '../database/entities';

@Injectable()
export class PlatformOperationsService {
  constructor(
    @InjectRepository(Organization)
    private readonly organizations: Repository<Organization>,
    @InjectRepository(PlatformUser)
    private readonly platformUsers: Repository<PlatformUser>,
    @InjectRepository(RecordingJob)
    private readonly recordingJobs: Repository<RecordingJob>,
    @InjectRepository(Call) private readonly calls: Repository<Call>,
    @InjectRepository(CallAsset) private readonly assets: Repository<CallAsset>,
    private readonly config: ConfigService,
  ) {}

  async metrics() {
    const [active, suspended, scheduled, purgeFailed, platformUsers, calls] =
      await Promise.all([
        this.organizations.count({
          where: { status: OrganizationStatus.Active, deletedAt: IsNull() },
        }),
        this.organizations.count({
          where: {
            status: OrganizationStatus.Suspended,
            deletedAt: IsNull(),
          },
        }),
        this.organizations.count({
          where: { purgeStatus: OrganizationPurgeStatus.Scheduled },
          withDeleted: true,
        }),
        this.organizations.count({
          where: { purgeStatus: OrganizationPurgeStatus.Failed },
          withDeleted: true,
        }),
        this.platformUsers.count({
          where: { status: PlatformUserStatus.Active },
        }),
        this.calls.count({ withDeleted: true }),
      ]);
    const storage = await this.assets
      .createQueryBuilder('asset')
      .select('COALESCE(SUM(asset."sizeBytes"), 0)', 'bytes')
      .where('asset.status = :status', { status: AssetStatus.Ready })
      .getRawOne<{ bytes: string }>();
    return {
      organizations: {
        active,
        suspended,
        deletionScheduled: scheduled,
        purgeFailed,
      },
      platformUsers: { active: platformUsers },
      consultations: { total: calls },
      assets: { readyBytes: storage?.bytes ?? '0' },
      generatedAt: new Date(),
    };
  }

  async operations() {
    const [pendingRecordings, failedRecordings, scheduledPurges, failedPurges] =
      await Promise.all([
        this.recordingJobs.count({
          where: {
            status: In([
              RecordingJobStatus.Starting,
              RecordingJobStatus.Recording,
              RecordingJobStatus.Ready,
              RecordingJobStatus.Processing,
              RecordingJobStatus.Retry,
            ]),
          },
        }),
        this.recordingJobs.count({
          where: { status: RecordingJobStatus.Failed },
        }),
        this.organizations.count({
          where: { purgeStatus: OrganizationPurgeStatus.Scheduled },
          withDeleted: true,
        }),
        this.organizations.count({
          where: { purgeStatus: OrganizationPurgeStatus.Failed },
          withDeleted: true,
        }),
      ]);
    return {
      providers: {
        media: this.config.get<string>('MEDIA_PROVIDER', 'fake'),
        assets: this.config.get<string>('ASSET_PROVIDER', 'cloudinary'),
        email: this.config.get<string>('EMAIL_PROVIDER', 'fake'),
      },
      recordingIngestion: {
        pending: pendingRecordings,
        failed: failedRecordings,
      },
      organizationPurge: { scheduled: scheduledPurges, failed: failedPurges },
      checkedAt: new Date(),
    };
  }
}
