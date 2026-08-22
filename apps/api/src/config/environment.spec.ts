import 'reflect-metadata';
import { validateEnvironment } from './environment';

const base = {
  NODE_ENV: 'development',
  PORT: 3000,
  WEB_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: 'postgresql://example:example@localhost:5432/example',
  JWT_ACCESS_SECRET: 'access-secret-with-more-than-32-characters',
  JWT_REFRESH_SECRET: 'refresh-secret-with-more-than-32-characters',
  DEVICE_JWT_SECRET: 'device-secret-with-more-than-32-characters',
  AUTH_TOKEN_SECRET: 'auth-token-secret-with-more-than-32-characters',
  PLATFORM_JWT_ACCESS_SECRET:
    'platform-access-secret-with-more-than-32-characters',
  PLATFORM_JWT_REFRESH_SECRET:
    'platform-refresh-secret-with-more-than-32-characters',
  PLATFORM_AUTH_TOKEN_SECRET:
    'platform-token-secret-with-more-than-32-characters',
  PLATFORM_MFA_ENCRYPTION_KEY: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=',
};

describe('validateEnvironment', () => {
  it('allows Cloudinary to be absent in local development', () => {
    expect(validateEnvironment(base).NODE_ENV).toBe('development');
  });

  it('requires all Cloudinary values when the provider is enabled', () => {
    expect(() =>
      validateEnvironment({ ...base, CLOUDINARY_CLOUD_NAME: 'test-cloud' }),
    ).toThrow('Cloudinary configuration must be complete');
  });

  it('requires a configured Cloudinary provider in production', () => {
    expect(() =>
      validateEnvironment({
        ...base,
        NODE_ENV: 'production',
        EMAIL_PROVIDER: 'resend',
        RESEND_API_KEY: 're_test',
        EMAIL_FROM: 'FIELDLINE <no-reply@example.test>',
        APP_PUBLIC_URL: 'https://fieldline.example',
      }),
    ).toThrow('Cloudinary configuration is required in production');
  });

  it('requires Resend in production', () => {
    expect(() =>
      validateEnvironment({ ...base, NODE_ENV: 'production' }),
    ).toThrow('Resend email delivery is required in production');
  });

  it('requires an explicit sender and public application URL in production', () => {
    expect(() =>
      validateEnvironment({
        ...base,
        NODE_ENV: 'production',
        EMAIL_PROVIDER: 'resend',
        RESEND_API_KEY: 're_test',
      }),
    ).toThrow('EMAIL_FROM is required in production');
  });
});
