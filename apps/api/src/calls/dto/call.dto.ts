import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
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
  ValidateNested,
} from 'class-validator';
import {
  AssetResourceType,
  CallMode,
  RecordingMode,
} from '../../database/entities';
import { ConsultationTargetSelectionDto } from './consultation-target.dto';

export class CreateCallDto {
  @IsEnum(CallMode)
  mode!: CallMode;

  @IsOptional()
  @IsEnum(RecordingMode)
  recordingMode?: RecordingMode;

  @IsBoolean()
  consentAcknowledged!: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ConsultationTargetSelectionDto)
  targets: ConsultationTargetSelectionDto[] = [];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  invitedUserIds: string[] = [];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  invitedDeviceIds: string[] = [];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  invitedContactIds: string[] = [];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  invitedGroupIds: string[] = [];
}

export class DeviceCreateCallDto {
  @IsEnum(CallMode)
  mode!: CallMode;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ConsultationTargetSelectionDto)
  targets: ConsultationTargetSelectionDto[] = [];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  invitedUserIds: string[] = [];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  invitedDeviceIds: string[] = [];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  invitedContactIds: string[] = [];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  invitedGroupIds: string[] = [];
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
