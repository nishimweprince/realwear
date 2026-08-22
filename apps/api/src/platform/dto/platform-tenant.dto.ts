import { Type } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { RecordingMode } from '../../database/entities';
import { PageQueryDto } from '../../common/dto/page-query.dto';

export class PlatformTenantSettingsDto {
  @IsOptional()
  @IsEnum(RecordingMode)
  defaultRecordingMode?: RecordingMode;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3650)
  retentionDays?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  timezone?: string;
}

export class CreatePlatformTenantDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name!: string;

  @IsString()
  @Matches(/^[a-z0-9-]+$/)
  @MaxLength(80)
  slug!: string;

  @IsEmail()
  adminEmail!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  adminFirstName!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  adminLastName!: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => PlatformTenantSettingsDto)
  settings?: PlatformTenantSettingsDto;
}

export class UpdatePlatformTenantDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => PlatformTenantSettingsDto)
  settings?: PlatformTenantSettingsDto;
}

export class DeletePlatformTenantDto {
  @IsString()
  slug!: string;

  @IsString()
  @Matches(/^DELETE$/)
  acknowledgement!: string;
}

export class PlatformTenantQueryDto extends PageQueryDto {}
