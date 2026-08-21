import type { Readable } from 'node:stream';
import type { AssetResourceType } from '../database/entities';

export const ASSET_PROVIDER = Symbol('ASSET_PROVIDER');

export interface SignedUploadRequest {
  organizationId: string;
  callId: string;
  assetId: string;
  resourceType: AssetResourceType;
}

export interface SignedUploadParameters {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  publicId: string;
  resourceType: AssetResourceType;
  deliveryType: 'authenticated';
}

export interface UploadResult {
  assetId: string;
  publicId: string;
  version: number;
  signature: string;
  resourceType: AssetResourceType;
  format: string;
  bytes: number;
}

export type ServerUploadResult = Omit<UploadResult, 'signature'>;

export interface DeliveryRequest {
  publicId: string;
  resourceType: AssetResourceType;
  format: string;
  expiresAt: number;
}

export interface DeleteAssetRequest {
  providerAssetId: string;
}

export interface AssetProvider {
  createSignedUpload(input: SignedUploadRequest): SignedUploadParameters;
  verifyUploadResult(result: UploadResult): boolean;
  createSignedDelivery(input: DeliveryRequest): string;
  uploadStream(
    stream: Readable,
    input: SignedUploadRequest,
  ): Promise<ServerUploadResult>;
  uploadChunkedStream(
    stream: Readable,
    input: SignedUploadRequest,
    chunkSizeBytes: number,
  ): Promise<ServerUploadResult>;
  deleteAsset(input: DeleteAssetRequest): Promise<'deleted' | 'already_absent'>;
}
