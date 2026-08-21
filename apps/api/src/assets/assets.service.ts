import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { ASSET_PROVIDER, type AssetProvider } from './asset-provider';
import { AssetStatus, CallAsset } from '../database/entities';

@Injectable()
export class AssetsService {
  constructor(
    @InjectRepository(CallAsset)
    private readonly assets: Repository<CallAsset>,
    @Inject(ASSET_PROVIDER) private readonly provider: AssetProvider,
    private readonly audit: AuditService,
  ) {}

  async createAccess(
    assetId: string,
    organizationId: string,
    actorUserId: string,
    request: { ip?: string; userAgent?: string },
  ) {
    const asset = await this.assets.findOne({
      where: { id: assetId, organizationId, status: AssetStatus.Ready },
    });
    if (!asset?.publicId || !asset.format) {
      throw new NotFoundException('Asset is not available');
    }

    const expiresAt = Math.floor(Date.now() / 1000) + 300;
    const url = this.provider.createSignedDelivery({
      publicId: asset.publicId,
      resourceType: asset.resourceType,
      format: asset.format,
      expiresAt,
    });
    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'asset.download',
      targetType: 'callAsset',
      targetId: asset.id,
      ip: request.ip,
      userAgent: request.userAgent,
      context: { callId: asset.callId, expiresAt },
    });
    return { url, expiresAt: new Date(expiresAt * 1000).toISOString() };
  }
}
