import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class AuthActionTokenDto {
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  token!: string;
}

export class AcceptInvitationDto extends AuthActionTokenDto {
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  newPassword!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  passwordConfirmation!: string;
}

export class ForgotPasswordDto {
  @IsString()
  @Matches(/^[a-z0-9-]+$/)
  organizationSlug!: string;

  @IsEmail()
  email!: string;
}

export class ResetPasswordDto extends AuthActionTokenDto {
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  newPassword!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  passwordConfirmation!: string;
}

export class ChangePasswordDto {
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

export class AuthTokenInspectionResponseDto {
  @ApiProperty({ enum: ['valid', 'invalid', 'expired', 'used', 'revoked'] })
  state!: string;

  @ApiPropertyOptional()
  email?: string;

  @ApiPropertyOptional()
  firstName?: string;

  @ApiPropertyOptional()
  lastName?: string;

  @ApiPropertyOptional()
  organizationName?: string;

  @ApiPropertyOptional()
  workspaceSlug?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  expiresAt?: Date;
}

export class AuthCompletionResponseDto {
  @ApiProperty()
  state!: string;

  @ApiProperty()
  workspaceSlug!: string;

  @ApiProperty({ example: '/login?workspace=northstar' })
  loginPath!: string;
}

export class GenericRecoveryResponseDto {
  @ApiProperty({
    example:
      'If the account is eligible, password reset instructions have been sent.',
  })
  message!: string;
}

export class AuthSessionResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: Date;

  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  revokedAt!: Date | null;

  @ApiProperty()
  current!: boolean;

  @ApiPropertyOptional({ nullable: true })
  ip!: string | null;

  @ApiPropertyOptional({ nullable: true })
  userAgent!: string | null;
}

export class RevokeSessionResponseDto {
  @ApiProperty()
  currentSessionRevoked!: boolean;
}
