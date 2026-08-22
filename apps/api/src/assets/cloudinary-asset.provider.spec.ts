import { ConfigService } from '@nestjs/config';
import { PassThrough } from 'node:stream';
import { v2 as cloudinary } from 'cloudinary';
import { AssetResourceType } from '../database/entities';
import { CloudinaryAssetProvider } from './cloudinary-asset.provider';

describe('CloudinaryAssetProvider', () => {
  const values: Record<string, string> = {
    CLOUDINARY_CLOUD_NAME: 'test-cloud',
    CLOUDINARY_API_KEY: 'test-key',
    CLOUDINARY_API_SECRET: 'test-secret',
  };
  const config = {
    get: (key: string) => values[key],
  } as ConfigService;

  it('creates authenticated, tenant-scoped signed upload parameters', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    const provider = new CloudinaryAssetProvider(config);
    const result = provider.createSignedUpload({
      organizationId: 'org-1',
      callId: 'call-1',
      assetId: 'asset-1',
      resourceType: AssetResourceType.Image,
    });
    expect(result).toMatchObject({
      cloudName: 'test-cloud',
      apiKey: 'test-key',
      timestamp: 1_700_000_000,
      publicId: 'organizations/org-1/calls/call-1/asset-1',
      resourceType: AssetResourceType.Image,
      deliveryType: 'authenticated',
    });
    expect(result.signature).not.toContain('test-secret');
    expect(result.signature).toBe(
      cloudinary.utils.api_sign_request(
        {
          public_id: 'organizations/org-1/calls/call-1/asset-1',
          timestamp: 1_700_000_000,
          type: 'authenticated',
        },
        'test-secret',
      ),
    );
    now.mockRestore();
  });

  it('handles the Cloudinary SDK single-response callback for chunked uploads', async () => {
    const upload = jest
      .spyOn(cloudinary.uploader, 'upload_chunked_stream')
      .mockImplementation((_options, callback) => {
        const stream = new PassThrough();
        process.nextTick(() =>
          callback?.({
            asset_id: 'provider-asset',
            public_id: 'organizations/org-1/calls/call-1/asset-1',
            version: 4,
            resource_type: 'video',
            format: 'mp4',
            bytes: 3,
          } as never),
        );
        return stream;
      });
    const provider = new CloudinaryAssetProvider(config);

    await expect(
      provider.uploadChunkedStream(
        PassThrough.from(['abc']),
        {
          organizationId: 'org-1',
          callId: 'call-1',
          assetId: 'asset-1',
          resourceType: AssetResourceType.Video,
        },
        5_242_880,
      ),
    ).resolves.toMatchObject({
      assetId: 'provider-asset',
      publicId: 'organizations/org-1/calls/call-1/asset-1',
      format: 'mp4',
      bytes: 3,
    });
    upload.mockRestore();
  });

  it('surfaces Cloudinary callback errors', async () => {
    const upload = jest
      .spyOn(cloudinary.uploader, 'upload_chunked_stream')
      .mockImplementation((_options, callback) => {
        const stream = new PassThrough();
        process.nextTick(() =>
          callback?.({ error: { message: 'quota exceeded' } } as never),
        );
        return stream;
      });
    const provider = new CloudinaryAssetProvider(config);

    await expect(
      provider.uploadChunkedStream(
        new PassThrough(),
        {
          organizationId: 'org-1',
          callId: 'call-1',
          assetId: 'asset-1',
          resourceType: AssetResourceType.Video,
        },
        5_242_880,
      ),
    ).rejects.toThrow('Cloudinary chunked upload failed: quota exceeded');
    upload.mockRestore();
  });

  it('verifies the provider response signature instead of trusting fields', () => {
    const provider = new CloudinaryAssetProvider(config);
    const response = {
      assetId: 'provider-asset',
      publicId: 'organizations/org-1/calls/call-1/asset-1',
      version: 4,
      resourceType: AssetResourceType.Image,
      format: 'jpg',
      bytes: 2048,
      signature: cloudinary.utils.api_sign_request(
        {
          public_id: 'organizations/org-1/calls/call-1/asset-1',
          version: 4,
        },
        'test-secret',
      ),
    };
    expect(provider.verifyUploadResult(response)).toBe(true);
    expect(
      provider.verifyUploadResult({ ...response, signature: 'tampered' }),
    ).toBe(false);
  });
});
