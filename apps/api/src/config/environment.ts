import { plainToInstance, Type } from 'class-transformer';
import {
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
  JWT_ACCESS_TTL = '15m';

  @IsString()
  JWT_REFRESH_TTL = '7d';

  @IsOptional()
  @IsString()
  CLOUDINARY_CLOUD_NAME?: string;

  @IsOptional()
  @IsString()
  CLOUDINARY_API_KEY?: string;

  @IsOptional()
  @IsString()
  CLOUDINARY_API_SECRET?: string;
}

export function validateEnvironment(config: Record<string, unknown>) {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, { skipMissingProperties: false });

  if (errors.length > 0) {
    throw new Error(errors.toString());
  }

  const secrets = [validated.JWT_ACCESS_SECRET, validated.JWT_REFRESH_SECRET];
  if (secrets.some((secret) => secret.length < 32)) {
    throw new Error('JWT secrets must each contain at least 32 characters');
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

  return validated;
}
