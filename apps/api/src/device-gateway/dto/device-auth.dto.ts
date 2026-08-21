import {
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';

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
}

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
