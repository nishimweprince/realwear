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
        resource_type: input.resourceType,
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
          if (error || !result) {
            reject(
              error instanceof Error
                ? error
                : new Error(
                    typeof error === 'string'
                      ? error
                      : 'Cloudinary returned no upload result',
                  ),
            );
            return;
          }
          resolve(this.mapResult(result));
        },
      );
      stream.on('error', reject);
      stream.pipe(upload);
    });
  }

  async deleteAsset(input: DeleteAssetRequest): Promise<void> {
    this.ensureConfigured();
    const rawResult: unknown = await cloudinary.uploader.destroy(
      input.publicId,
      {
        resource_type: input.resourceType,
        type: 'authenticated',
        invalidate: true,
      },
    );
    const result = this.record(rawResult);
    const outcome = typeof result.result === 'string' ? result.result : '';
    if (!['ok', 'not found'].includes(outcome)) {
      throw new Error('Cloudinary deletion failed: ' + outcome);
    }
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

  private ensureConfigured() {
    if (!this.cloudName || !this.apiKey || !this.apiSecret) {
      throw new ServiceUnavailableException(
        'Cloudinary is not configured in this environment',
      );
    }
  }
}
