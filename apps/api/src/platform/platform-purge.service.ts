import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, LessThanOrEqual, Repository } from 'typeorm';
import { ASSET_PROVIDER, type AssetProvider } from '../assets/asset-provider';
import {
  AssetStatus,
  Call,
  CallAsset,
  CallStatus,
  ControlGrant,
  Device,
  DeviceProvisioningCode,
  MediaWebhookEvent,
  Organization,
  OrganizationPurgeStatus,
  UserInvitation,
} from '../database/entities';
import { MEDIA_PROVIDER, type MediaProvider } from '../media/media-provider';
import { PlatformAuditService } from './platform-audit.service';

@Injectable()
export class PlatformPurgeService {
  private readonly stuckAfterMs = 15 * 60_000;

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Organization)
    private readonly organizations: Repository<Organization>,
    @InjectRepository(Call) private readonly calls: Repository<Call>,
    @InjectRepository(CallAsset) private readonly assets: Repository<CallAsset>,
    @Inject(ASSET_PROVIDER) private readonly assetProvider: AssetProvider,
    @Inject(MEDIA_PROVIDER) private readonly mediaProvider: MediaProvider,
    private readonly audit: PlatformAuditService,
  ) {}

  async processDue(now = new Date(), limit = 3) {
    await this.recoverStuck(now);
    const due = await this.organizations.find({
      where: {
        purgeStatus: In([
          OrganizationPurgeStatus.Scheduled,
          OrganizationPurgeStatus.Failed,
        ]),
        purgeNextAttemptAt: LessThanOrEqual(now),
      },
      withDeleted: true,
      order: { purgeNextAttemptAt: 'ASC' },
      take: limit,
    });
    let completed = 0;
    let failed = 0;
    for (const organization of due) {
      const outcome = await this.processOne(organization.id, now);
      if (outcome === 'completed') completed += 1;
      if (outcome === 'failed') failed += 1;
    }
    return { scanned: due.length, completed, failed };
  }

  async processOne(organizationId: string, now = new Date()) {
    const claimed = await this.dataSource.transaction(async (manager) => {
      const organization = await manager
        .getRepository(Organization)
        .createQueryBuilder('organization')
        .withDeleted()
        .setLock('pessimistic_write')
        .where('organization.id = :id', { id: organizationId })
        .getOne();
      if (
        !organization ||
        ![
          OrganizationPurgeStatus.Scheduled,
          OrganizationPurgeStatus.Failed,
        ].includes(organization.purgeStatus) ||
        !organization.purgeNextAttemptAt ||
        organization.purgeNextAttemptAt > now
      ) {
        return null;
      }
      organization.purgeStatus = OrganizationPurgeStatus.Processing;
      organization.purgeAttempts += 1;
      organization.purgeLastAttemptAt = now;
      organization.purgeFailureCode = null;
      await manager.getRepository(Organization).save(organization);
      return organization;
    });
    if (!claimed) return 'skipped' as const;

    await this.audit.record({
      organizationId,
      action: 'platform.tenant.purge_started',
      targetType: 'organization',
      targetId: organizationId,
      context: { attempt: claimed.purgeAttempts },
    });
    try {
      const calls = await this.calls.find({
        where: {
          organizationId,
          status: In([
            CallStatus.Created,
            CallStatus.Ringing,
            CallStatus.Active,
          ]),
        },
      });
      for (const call of calls) {
        if (call.roomName) await this.mediaProvider.endRoom(call.roomName);
      }

      const assets = await this.assets.find({
        where: {
          organizationId,
          status: In([AssetStatus.Ready, AssetStatus.Failed]),
        },
      });
      for (const asset of assets) {
        if (!asset.providerAssetId) continue;
        const outcome = await this.assetProvider.deleteAsset({
          providerAssetId: asset.providerAssetId,
        });
        asset.status = AssetStatus.Deleted;
        asset.metadata = {
          ...asset.metadata,
          purgeDeletionOutcome: outcome,
          purgeDeletedAt: now.toISOString(),
        };
        await this.assets.save(asset);
      }

      await this.dataSource.transaction(async (manager) => {
        // The tenant Role side of the existing user_roles join table does not
        // carry ON DELETE CASCADE. Remove only this organization's join rows
        // before organization cascades choose an arbitrary child-delete order.
        await manager.query(
          'DELETE FROM "user_roles" WHERE "userId" IN (SELECT "id" FROM "users" WHERE "organizationId" = $1) OR "roleId" IN (SELECT "id" FROM "roles" WHERE "organizationId" = $1)',
          [organizationId],
        );
        await manager.getRepository(UserInvitation).delete({ organizationId });
        await manager
          .getRepository(DeviceProvisioningCode)
          .delete({ organizationId });
        await manager.getRepository(ControlGrant).delete({ organizationId });
        await manager
          .getRepository(MediaWebhookEvent)
          .delete({ organizationId });
        await manager.getRepository(Device).delete({ organizationId });
        await manager
          .getRepository(Organization)
          .delete({ id: organizationId });
      });
      await this.audit.record({
        organizationId,
        action: 'platform.tenant.purge_completed',
        targetType: 'organization',
        targetId: organizationId,
        context: { attempt: claimed.purgeAttempts },
      });
      return 'completed' as const;
    } catch (error) {
      const failureCode = this.failureCode(error);
      const delay = Math.min(
        24 * 60 * 60_000,
        60_000 * 2 ** Math.min(claimed.purgeAttempts - 1, 10),
      );
      await this.organizations
        .createQueryBuilder()
        .update()
        .set({
          purgeStatus: OrganizationPurgeStatus.Failed,
          purgeFailureCode: failureCode,
          purgeNextAttemptAt: new Date(now.getTime() + delay),
        })
        .where('id = :id', { id: organizationId })
        .execute();
      await this.audit.record({
        organizationId,
        action: 'platform.tenant.purge_failed',
        targetType: 'organization',
        targetId: organizationId,
        context: { attempt: claimed.purgeAttempts, failureCode },
      });
      return 'failed' as const;
    }
  }

  private async recoverStuck(now: Date) {
    await this.organizations
      .createQueryBuilder()
      .update()
      .set({
        purgeStatus: OrganizationPurgeStatus.Failed,
        purgeFailureCode: 'worker_interrupted',
        purgeNextAttemptAt: now,
      })
      .where('"purgeStatus" = :status', {
        status: OrganizationPurgeStatus.Processing,
      })
      .andWhere('"purgeLastAttemptAt" <= :threshold', {
        threshold: new Date(now.getTime() - this.stuckAfterMs),
      })
      .execute();
  }

  private failureCode(error: unknown) {
    const message = (error instanceof Error ? error.message : 'purge failed')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return message.slice(0, 120) || 'purge_failed';
  }
}
