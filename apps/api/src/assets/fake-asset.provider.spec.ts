import { Readable } from 'node:stream';
import { AssetResourceType } from '../database/entities';
import { FakeAssetProvider } from './fake-asset.provider';

describe('FakeAssetProvider', () => {
  const input = {
    organizationId: 'org-1',
    callId: 'call-1',
    assetId: 'asset-1',
    resourceType: AssetResourceType.Image,
  };

  it('maps every asset to an organization and call scoped public id', async () => {
    const provider = new FakeAssetProvider();
    expect(provider.createSignedUpload(input)).toMatchObject({
      publicId: 'organizations/org-1/calls/call-1/asset-1',
      deliveryType: 'authenticated',
    });
    await expect(
      provider.uploadStream(Readable.from('image'), input),
    ).resolves.toMatchObject({
      assetId: 'asset-asset-1',
      publicId: 'organizations/org-1/calls/call-1/asset-1',
    });
  });

  it('makes provider failures observable to callers', () => {
    const provider = new FakeAssetProvider();
    provider.shouldFail = true;
    expect(() => provider.createSignedUpload(input)).toThrow(
      'Fake asset provider failure',
    );
  });
});
