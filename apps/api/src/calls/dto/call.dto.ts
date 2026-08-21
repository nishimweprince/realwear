import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import {
  AssetResourceType,
  CallMode,
  RecordingMode,
} from '../../database/entities';

export class CreateCallDto {
  @IsEnum(CallMode)
  mode!: CallMode;

  @IsOptional()
  @IsEnum(RecordingMode)
  recordingMode?: RecordingMode;

  @IsBoolean()
  consentAcknowledged!: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  invitedUserIds!: string[];
}

export enum InvitationResponse {
  Accept = 'accept',
  Decline = 'decline',
}

export class RespondInvitationDto {
  @IsEnum(InvitationResponse)
  response!: InvitationResponse;
}

export class CompleteScreenshotDto {
  @IsString()
  providerAssetId!: string;

  @IsString()
  publicId!: string;

  @IsInt()
  @Min(1)
  @Type(() => Number)
  version!: number;

  @IsString()
  signature!: string;

  @IsEnum(AssetResourceType)
  resourceType!: AssetResourceType;

  @IsString()
  deliveryType!: string;

  @IsString()
  format!: string;

  @IsString()
  contentType!: string;

  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  @Type(() => Number)
  bytes!: number;
}
