import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary';
import type { Readable } from 'node:stream';
import {
  type AssetProvider,
  type DeleteAssetRequest,
  type DeliveryRequest,
  type ServerUploadResult,
  type SignedUploadParameters,
  type SignedUploadRequest,
  type UploadResult,
} from './asset-provider';

@Injectable()
export class CloudinaryAssetProvider implements AssetProvider {
  private readonly cloudName?: string;
  private readonly apiKey?: string;
  private readonly apiSecret?: string;

  constructor(config: ConfigService) {
    this.cloudName = config.get<string>('CLOUDINARY_CLOUD_NAME');
    this.apiKey = config.get<string>('CLOUDINARY_API_KEY');
    this.apiSecret = config.get<string>('CLOUDINARY_API_SECRET');
    if (this.cloudName && this.apiKey && this.apiSecret) {
      cloudinary.config({
        cloud_name: this.cloudName,
        api_key: this.apiKey,
        api_secret: this.apiSecret,
        secure: true,
      });
    }
  }

  createSignedUpload(input: SignedUploadRequest): SignedUploadParameters {
    this.ensureConfigured();
    const timestamp = Math.floor(Date.now() / 1000);
    const publicId = this.publicId(input);
    const signature = cloudinary.utils.api_sign_request(
      {
        public_id: publicId,
        timestamp,
        type: 'authenticated',
      },
      this.apiSecret!,
    );
    return {
      cloudName: this.cloudName!,
      apiKey: this.apiKey!,
      timestamp,
      signature,
      publicId,
      resourceType: input.resourceType,
      deliveryType: 'authenticated',
    };
  }

  verifyUploadResult(result: UploadResult): boolean {
    this.ensureConfigured();
    const expected = cloudinary.utils.api_sign_request(
      { public_id: result.publicId, version: result.version },
      this.apiSecret!,
    );
    return expected === result.signature;
  }

  createSignedDelivery(input: DeliveryRequest): string {
    this.ensureConfigured();
    return cloudinary.utils.private_download_url(input.publicId, input.format, {
      resource_type: input.resourceType,
      type: 'authenticated',
      expires_at: input.expiresAt,
      attachment: false,
    });
  }

  uploadStream(
    stream: Readable,
    input: SignedUploadRequest,
  ): Promise<ServerUploadResult> {
    this.ensureConfigured();
    return new Promise((resolve, reject) => {
      const upload = cloudinary.uploader.upload_stream(
        {
          public_id: this.publicId(input),
          resource_type: input.resourceType,
          type: 'authenticated',
          overwrite: false,
        },
        (error, result) => {
          const response = result ?? error;
          if (
            !response ||
            (result === undefined && this.isUploadError(response))
          ) {
            reject(this.uploadError(response, 'upload'));
            return;
          }
          resolve(this.mapResult(response as UploadApiResponse));
        },
      );
      stream.on('error', reject);
      stream.pipe(upload);
    });
  }

  uploadChunkedStream(
    stream: Readable,
    input: SignedUploadRequest,
    chunkSizeBytes: number,
  ): Promise<ServerUploadResult> {
    this.ensureConfigured();
    return new Promise((resolve, reject) => {
      const upload = cloudinary.uploader.upload_chunked_stream(
        {
          public_id: this.publicId(input),
          resource_type: input.resourceType,
          type: 'authenticated',
          overwrite: false,
          chunk_size: chunkSizeBytes,
        },
        (error, result) => {
          const response = result ?? error;
          if (
            !response ||
            (result === undefined && this.isUploadError(response))
          ) {
            reject(this.uploadError(response, 'chunked upload'));
            return;
          }
          resolve(this.mapResult(response as UploadApiResponse));
        },
      );
      stream.on('error', reject);
      stream.pipe(upload);
    });
  }

  async deleteAsset(
    input: DeleteAssetRequest,
  ): Promise<'deleted' | 'already_absent'> {
    this.ensureConfigured();
    const rawResult: unknown =
      await cloudinary.api.delete_resources_by_asset_ids(
        [input.providerAssetId],
        { invalidate: true },
      );
    const result = this.record(rawResult);
    const deleted = this.record(result.deleted);
    const rawOutcome = deleted[input.providerAssetId];
    const outcome = typeof rawOutcome === 'string' ? rawOutcome : '';
    if (outcome === 'deleted') return 'deleted';
    if (['not_found', 'not found'].includes(outcome)) return 'already_absent';
    if (!outcome) {
      throw new Error('Cloudinary deletion returned no asset outcome');
    }
    throw new Error('Cloudinary deletion failed: ' + outcome);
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

  private mapResult(result: UploadApiResponse): ServerUploadResult {
    const value = this.record(result);
    const resourceType = String(value.resource_type);
    if (!['image', 'video', 'raw'].includes(resourceType)) {
      throw new Error('Cloudinary returned an unsupported resource type');
    }
    return {
      assetId: String(value.asset_id),
      publicId: String(value.public_id),
      version: Number(value.version),
      resourceType: resourceType as ServerUploadResult['resourceType'],
      format: String(value.format),
      bytes: Number(value.bytes),
    };
  }

  private record(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object') {
      throw new Error('Cloudinary returned an invalid response');
    }
    return value as Record<string, unknown>;
  }

  private isUploadError(value: unknown): boolean {
    if (!value || typeof value !== 'object') return true;
    const record = value as Record<string, unknown>;
    return 'error' in record || typeof record.message === 'string';
  }

  private uploadError(response: unknown, operation: string) {
    const record =
      response && typeof response === 'object'
        ? (response as Record<string, unknown>)
        : undefined;
    const nested =
      record?.error && typeof record.error === 'object'
        ? (record.error as Record<string, unknown>)
        : undefined;
    const rawMessage = nested?.message ?? record?.message;
    const message = typeof rawMessage === 'string' ? rawMessage : '';
    return new Error(
      message
        ? `Cloudinary ${operation} failed: ${message}`
        : `Cloudinary returned no ${operation} result`,
    );
  }

  private ensureConfigured() {
    if (!this.cloudName || !this.apiKey || !this.apiSecret) {
      throw new ServiceUnavailableException(
        'Cloudinary is not configured in this environment',
      );
    }
  }
}
