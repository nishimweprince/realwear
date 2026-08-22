import { Transform, Type } from 'class-transformer';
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
  MaxLength,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  AssetResourceType,
  CallMode,
  RecordingMode,
} from '../../database/entities';
import { ConsultationTargetSelectionDto } from './consultation-target.dto';

function trimAgenda(value: unknown) {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateCallDto {
  @Transform(({ value }) => trimAgenda(value as unknown))
  @IsString({ message: 'Agenda must be text' })
  @MinLength(1, { message: 'Agenda is required' })
  @MaxLength(500, { message: 'Agenda must be 500 characters or fewer' })
  agenda!: string;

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
  @Transform(({ value }) => trimAgenda(value as unknown))
  @IsString({ message: 'Agenda must be text' })
  @MinLength(1, { message: 'Agenda is required' })
  @MaxLength(500, { message: 'Agenda must be 500 characters or fewer' })
  agenda!: string;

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

export class LeaveCallDto {
  @IsOptional()
  @IsUUID('4')
  switchToCallId?: string;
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
