import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class DeviceTokenDto {
  @IsUUID()
  deviceId!: string;

  @IsString()
  credential!: string;
}

export class IssueProvisioningCodeDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  capabilities?: string[];
}

class BrowserBrandDto {
  @IsString()
  @MaxLength(80)
  brand!: string;

  @IsString()
  @MaxLength(40)
  version!: string;
}

class ScreenProfileDto {
  @IsInt()
  @Min(0)
  @Max(100_000)
  width!: number;

  @IsInt()
  @Min(0)
  @Max(100_000)
  height!: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  pixelRatio!: number;
}

class MediaProfileDto {
  @IsInt()
  @Min(0)
  @Max(1000)
  videoInputs!: number;

  @IsInt()
  @Min(0)
  @Max(1000)
  audioInputs!: number;

  @IsInt()
  @Min(0)
  @Max(1000)
  audioOutputs!: number;
}

/**
 * Every field is optional: this arrives from a public endpoint on hardware we
 * do not control, and browsers differ widely in what they expose. Lengths are
 * capped here because the result is persisted verbatim into jsonb.
 */
export class HardwareProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(512)
  userAgent?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  manufacturer?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  platform?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  platformVersion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  model?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BrowserBrandDto)
  browserBrands?: BrowserBrandDto[];

  @IsOptional()
  @IsBoolean()
  mobile?: boolean;

  @IsOptional()
  @ValidateNested()
  @Type(() => ScreenProfileDto)
  screen?: ScreenProfileDto;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(4096)
  hardwareConcurrency?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(4096)
  deviceMemoryGb?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(35, { each: true })
  languages?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(80)
  timeZone?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => MediaProfileDto)
  media?: MediaProfileDto;
}

export class PairDeviceDto {
  @IsString()
  @MaxLength(80)
  organizationSlug!: string;

  @IsString()
  @MaxLength(160)
  identifier!: string;

  @IsString()
  @Length(6, 6)
  code!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  appVersion?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => HardwareProfileDto)
  hardwareProfile?: HardwareProfileDto;
}

export class ResolveEnrollmentDto {
  @IsString()
  @MaxLength(160)
  token!: string;
}

export class ClaimEnrollmentDto extends ResolveEnrollmentDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => HardwareProfileDto)
  hardwareProfile?: HardwareProfileDto;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  identifier?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  label?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  appVersion?: string;
}
