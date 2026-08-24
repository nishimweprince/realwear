import { plainToInstance, Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Min,
  validateSync,
} from 'class-validator';

export class EnvironmentVariables {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV = 'development';

  @IsInt()
  @Min(1)
  @Type(() => Number)
  PORT = 3000;

  @IsUrl({ require_tld: false })
  WEB_ORIGIN = 'http://localhost:5173';

  @IsString()
  DATABASE_URL!: string;

  @IsString()
  JWT_ACCESS_SECRET!: string;

  @IsString()
  JWT_REFRESH_SECRET!: string;

  @IsString()
  DEVICE_JWT_SECRET!: string;

  @IsString()
  JWT_ACCESS_TTL = '15m';

  @IsString()
  JWT_REFRESH_TTL = '7d';

  @IsString()
  PLATFORM_JWT_ACCESS_SECRET!: string;

  @IsString()
  PLATFORM_JWT_REFRESH_SECRET!: string;

  @IsString()
  PLATFORM_JWT_ACCESS_TTL = '5m';

  @IsString()
  PLATFORM_JWT_REFRESH_TTL = '24h';

  @IsString()
  PLATFORM_AUTH_TOKEN_SECRET!: string;

  @IsString()
  PLATFORM_MFA_ENCRYPTION_KEY!: string;

  @IsInt()
  @Min(60)
  @Type(() => Number)
  PLATFORM_MFA_CHALLENGE_TTL_SECONDS = 300;

  @IsInt()
  @Min(300)
  @Type(() => Number)
  PLATFORM_INVITATION_TTL_SECONDS = 86_400;

  @IsInt()
  @Min(1)
  @Type(() => Number)
  ORGANIZATION_PURGE_GRACE_DAYS = 30;

  @IsOptional()
  @IsEmail()
  PLATFORM_OWNER_EMAIL?: string;

  @IsOptional()
  @IsString()
  PLATFORM_OWNER_PASSWORD?: string;

  @IsOptional()
  @IsString()
  PLATFORM_OWNER_FIRST_NAME?: string;

  @IsOptional()
  @IsString()
  PLATFORM_OWNER_LAST_NAME?: string;

  @IsString()
  AUTH_TOKEN_SECRET!: string;

  @IsIn(['fake', 'resend'])
  EMAIL_PROVIDER: 'fake' | 'resend' = 'fake';

  @IsOptional()
  @IsString()
  RESEND_API_KEY?: string;

  @IsString()
  EMAIL_FROM = 'FIELDLINE <no-reply@localhost>';

  @IsOptional()
  @IsEmail()
  EMAIL_REPLY_TO?: string;

  @IsUrl({ require_tld: false })
  APP_PUBLIC_URL = 'http://localhost:5173';

  @IsInt()
  @Min(300)
  @Type(() => Number)
  USER_INVITATION_TTL_SECONDS = 259_200;

  @IsInt()
  @Min(300)
  @Type(() => Number)
  PASSWORD_RESET_TTL_SECONDS = 1_800;

  @IsOptional()
  @IsString()
  CLOUDINARY_CLOUD_NAME?: string;

  @IsOptional()
  @IsString()
  CLOUDINARY_API_KEY?: string;

  @IsOptional()
  @IsString()
  CLOUDINARY_API_SECRET?: string;

  @IsIn(['fake', 'cloudinary'])
  ASSET_PROVIDER: 'fake' | 'cloudinary' = 'cloudinary';

  @IsIn(['fake', 'livekit'])
  MEDIA_PROVIDER: 'fake' | 'livekit' = 'fake';

  @IsOptional()
  @IsUrl({ require_tld: false })
  LIVEKIT_API_URL?: string;

  @IsOptional()
  @IsString()
  LIVEKIT_WS_URL?: string;

  @IsOptional()
  @IsString()
  LIVEKIT_API_KEY?: string;

  @IsOptional()
  @IsString()
  LIVEKIT_API_SECRET?: string;

  @IsOptional()
  @IsString()
  LIVEKIT_WEBHOOK_KEY?: string;

  @IsOptional()
  @IsString()
  LIVEKIT_WEBHOOK_SECRET?: string;

  @IsInt()
  @Min(60)
  @Type(() => Number)
  LIVEKIT_TOKEN_TTL_SECONDS = 300;

  @IsInt()
  @Min(60)
  @Type(() => Number)
  CALL_INVITATION_TTL_SECONDS = 900;

  @IsInt()
  @Min(60)
  @Type(() => Number)
  DEVICE_PROVISIONING_CODE_TTL_SECONDS = 900;

  @IsInt()
  @Min(60)
  @Type(() => Number)
  DEVICE_ACCESS_TTL_SECONDS = 900;

  @IsInt()
  @Min(5)
  @Type(() => Number)
  DEVICE_HEARTBEAT_INTERVAL_SECONDS = 30;

  @IsInt()
  @Min(15)
  @Type(() => Number)
  DEVICE_OFFLINE_AFTER_SECONDS = 90;

  @IsInt()
  @Min(5)
  @Type(() => Number)
  MESSAGING_HEARTBEAT_INTERVAL_SECONDS = 25;

  @IsInt()
  @Min(15)
  @Type(() => Number)
  MESSAGING_PRESENCE_TTL_SECONDS = 75;

  @IsInt()
  @Min(15)
  @Type(() => Number)
  MESSAGING_SOCKET_TICKET_TTL_SECONDS = 60;

  @IsInt()
  @Min(60)
  @Type(() => Number)
  CONTROL_GRANT_TTL_SECONDS = 600;

  @IsInt()
  @Min(1024)
  @Type(() => Number)
  SCREENSHOT_MAX_BYTES = 10_485_760;

  @IsInt()
  @Min(5_242_880)
  @Type(() => Number)
  RECORDING_UPLOAD_CHUNK_BYTES = 20_971_520;

  @IsInt()
  @Min(5_242_880)
  @Type(() => Number)
  CLOUDINARY_MAX_UPLOAD_BYTES = 104_857_600;

  @IsString()
  RECORDING_STAGING_DIR = '/var/lib/consultation-recordings';

  @IsString()
  RECORDING_EGRESS_MOUNT_PATH = '/recordings';

  @IsInt()
  @Min(1)
  @Type(() => Number)
  RECORDING_MAX_ATTEMPTS = 8;

  @IsInt()
  @Min(250)
  @Type(() => Number)
  WORKER_POLL_INTERVAL_MS = 5000;

  @IsInt()
  @Min(60_000)
  @Type(() => Number)
  RETENTION_INTERVAL_MS = 3_600_000;

  @IsOptional()
  @IsString()
  REDIS_URL?: string;
}

export function validateEnvironment(config: Record<string, unknown>) {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, { skipMissingProperties: false });

  if (errors.length > 0) {
    throw new Error(errors.toString());
  }

  const secrets = [
    validated.JWT_ACCESS_SECRET,
    validated.JWT_REFRESH_SECRET,
    validated.DEVICE_JWT_SECRET,
    validated.PLATFORM_JWT_ACCESS_SECRET,
    validated.PLATFORM_JWT_REFRESH_SECRET,
  ];
  if (secrets.some((secret) => secret.length < 32)) {
    throw new Error('JWT secrets must each contain at least 32 characters');
  }
  if (validated.AUTH_TOKEN_SECRET.length < 32) {
    throw new Error('AUTH_TOKEN_SECRET must contain at least 32 characters');
  }
  if (validated.PLATFORM_AUTH_TOKEN_SECRET.length < 32) {
    throw new Error(
      'PLATFORM_AUTH_TOKEN_SECRET must contain at least 32 characters',
    );
  }
  let platformMfaKey: Buffer;
  try {
    platformMfaKey = Buffer.from(
      validated.PLATFORM_MFA_ENCRYPTION_KEY,
      'base64',
    );
  } catch {
    throw new Error('PLATFORM_MFA_ENCRYPTION_KEY must be base64 encoded');
  }
  if (platformMfaKey.length !== 32) {
    throw new Error(
      'PLATFORM_MFA_ENCRYPTION_KEY must decode to exactly 32 bytes',
    );
  }
  if (validated.NODE_ENV === 'production') {
    if (validated.EMAIL_PROVIDER !== 'resend') {
      throw new Error('Resend email delivery is required in production');
    }
    if (!validated.RESEND_API_KEY) {
      throw new Error('RESEND_API_KEY is required in production');
    }
    if (
      typeof config.EMAIL_FROM !== 'string' ||
      !validated.EMAIL_FROM.trim() ||
      !validated.EMAIL_FROM.includes('@')
    ) {
      throw new Error('EMAIL_FROM is required in production');
    }
    if (
      typeof config.APP_PUBLIC_URL !== 'string' ||
      !validated.APP_PUBLIC_URL.trim()
    ) {
      throw new Error('APP_PUBLIC_URL is required in production');
    }
  }
  if (
    validated.DEVICE_OFFLINE_AFTER_SECONDS <=
    validated.DEVICE_HEARTBEAT_INTERVAL_SECONDS
  ) {
    throw new Error(
      'DEVICE_OFFLINE_AFTER_SECONDS must exceed the heartbeat interval',
    );
  }
  if (
    validated.MESSAGING_PRESENCE_TTL_SECONDS <=
    validated.MESSAGING_HEARTBEAT_INTERVAL_SECONDS
  ) {
    throw new Error(
      'MESSAGING_PRESENCE_TTL_SECONDS must exceed the heartbeat interval',
    );
  }

  const cloudinaryValues = [
    validated.CLOUDINARY_CLOUD_NAME,
    validated.CLOUDINARY_API_KEY,
    validated.CLOUDINARY_API_SECRET,
  ];
  const configuredCount = cloudinaryValues.filter(Boolean).length;
  if (configuredCount > 0 && configuredCount < cloudinaryValues.length) {
    throw new Error('Cloudinary configuration must be complete when enabled');
  }
  if (
    validated.NODE_ENV === 'production' &&
    configuredCount !== cloudinaryValues.length
  ) {
    throw new Error('Cloudinary configuration is required in production');
  }
  if (
    validated.NODE_ENV === 'production' &&
    validated.ASSET_PROVIDER !== 'cloudinary'
  ) {
    throw new Error('Cloudinary asset provider is required in production');
  }

  if (validated.MEDIA_PROVIDER === 'livekit') {
    const livekitValues = [
      validated.LIVEKIT_API_URL,
      validated.LIVEKIT_WS_URL,
      validated.LIVEKIT_API_KEY,
      validated.LIVEKIT_API_SECRET,
    ];
    if (livekitValues.some((value) => !value)) {
      throw new Error('LiveKit configuration must be complete when enabled');
    }
    if (validated.LIVEKIT_API_SECRET!.length < 32) {
      throw new Error('LiveKit API secret must contain at least 32 characters');
    }
    const webhookCount = [
      validated.LIVEKIT_WEBHOOK_KEY,
      validated.LIVEKIT_WEBHOOK_SECRET,
    ].filter(Boolean).length;
    if (webhookCount === 1) {
      throw new Error(
        'LiveKit webhook configuration must be complete when overridden',
      );
    }
  }

  if (validated.NODE_ENV === 'production' && !validated.REDIS_URL) {
    throw new Error('Redis configuration is required in production');
  }

  return validated;
}
