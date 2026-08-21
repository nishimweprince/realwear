import type { Readable } from 'node:stream';
import { AssetResourceType } from '../database/entities';
import type {
  AssetProvider,
  DeleteAssetRequest,
  DeliveryRequest,
  ServerUploadResult,
  SignedUploadParameters,
  SignedUploadRequest,
  UploadResult,
} from './asset-provider';

export class FakeAssetProvider implements AssetProvider {
  deleted: DeleteAssetRequest[] = [];
  shouldFail = false;

  createSignedUpload(input: SignedUploadRequest): SignedUploadParameters {
    this.assertAvailable();
    return {
      cloudName: 'test-cloud',
      apiKey: 'test-key',
      timestamp: 1_700_000_000,
      signature: 'verified-test-signature',
      publicId: this.publicId(input),
      resourceType: input.resourceType,
      deliveryType: 'authenticated',
    };
  }

  verifyUploadResult(result: UploadResult): boolean {
    this.assertAvailable();
    return result.signature === 'verified-test-signature';
  }

  createSignedDelivery(input: DeliveryRequest): string {
    this.assertAvailable();
    return (
      'https://assets.test/authenticated/' +
      input.publicId +
      '.' +
      input.format +
      '?expires=' +
      input.expiresAt
    );
  }

  uploadStream(
    _stream: Readable,
    input: SignedUploadRequest,
  ): Promise<ServerUploadResult> {
    this.assertAvailable();
    return Promise.resolve({
      assetId: 'asset-' + input.assetId,
      publicId: this.publicId(input),
      version: 1,
      resourceType: input.resourceType,
      format: input.resourceType === AssetResourceType.Video ? 'mp4' : 'jpg',
      bytes: 1024,
    });
  }

  uploadChunkedStream(
    stream: Readable,
    input: SignedUploadRequest,
    chunkSizeBytes: number,
  ): Promise<ServerUploadResult> {
    void chunkSizeBytes;
    return this.uploadStream(stream, input);
  }

  deleteAsset(
    input: DeleteAssetRequest,
  ): Promise<'deleted' | 'already_absent'> {
    this.assertAvailable();
    this.deleted.push(input);
    return Promise.resolve('deleted');
  }

  private publicId(input: SignedUploadRequest) {
    return (
      'organizations/' +
      input.organizationId +
      '/calls/' +
      input.callId +
      '/' +
      input.assetId
    );
  }

  private assertAvailable() {
    if (this.shouldFail) {
      throw new Error('Fake asset provider failure');
    }
  }
}
