import { NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import type { AuditService } from '../audit/audit.service';
import { CallAsset } from '../database/entities';
import { AssetsService } from './assets.service';
import { FakeAssetProvider } from './fake-asset.provider';

describe('AssetsService', () => {
  it('does not sign access when the tenant-scoped asset query misses', async () => {
    const findOne = jest.fn().mockResolvedValue(null);
    const repository = { findOne } as unknown as Repository<CallAsset>;
    const provider = new FakeAssetProvider();
    const sign = jest.spyOn(provider, 'createSignedDelivery');
    const audit = { record: jest.fn() } as unknown as AuditService;
    const service = new AssetsService(repository, provider, audit);

    await expect(
      service.createAccess('asset-other-org', 'org-1', 'user-1', {}),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findOne).toHaveBeenCalledWith({
      where: {
        id: 'asset-other-org',
        organizationId: 'org-1',
        status: 'ready',
      },
    });
    expect(sign).not.toHaveBeenCalled();
  });
});
