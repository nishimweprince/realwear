import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';

export class PlatformLoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;
}

export class PlatformChallengeDto {
  @IsString()
  @MinLength(32)
  challengeToken!: string;
}

export class PlatformMfaVerifyDto extends PlatformChallengeDto {
  @IsOptional()
  @IsString()
  @Length(6, 6)
  mfaCode?: string;

  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(32)
  recoveryCode?: string;
}

export class AcceptPlatformInvitationDto {
  @IsString()
  @MinLength(32)
  token!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  newPassword!: string;

  @IsString()
  passwordConfirmation!: string;
}

export class PlatformInvitationTokenDto {
  @IsString()
  @MinLength(32)
  token!: string;
}

export class PlatformRecoveryMethodDto {
  @IsIn(['totp', 'recovery'])
  method!: 'totp' | 'recovery';
}

export class PlatformChangePasswordDto {
  @IsString()
  @MaxLength(128)
  currentPassword!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  newPassword!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  passwordConfirmation!: string;
}

export class PlatformResetMfaDto {
  @IsString()
  @MaxLength(128)
  currentPassword!: string;

  @IsOptional()
  @IsString()
  @Length(6, 6)
  mfaCode?: string;

  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(32)
  recoveryCode?: string;
}
