import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { DeviceStatus, DeviceType } from '../../database/entities';

export class CreateDeviceDto {
  @IsUUID()
  contactId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  label!: string;

  @IsEnum(DeviceType)
  type!: DeviceType;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  identifier!: string;

  @IsOptional()
  @IsEnum(DeviceStatus)
  status: DeviceStatus = DeviceStatus.Unprovisioned;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  appVersion?: string;
}

export class UpdateDeviceDto {
  @IsOptional()
  @IsUUID()
  contactId?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  label?: string;

  @IsOptional()
  @IsEnum(DeviceType)
  type?: DeviceType;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  identifier?: string;

  @IsOptional()
  @IsEnum(DeviceStatus)
  status?: DeviceStatus;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  appVersion?: string;
}
