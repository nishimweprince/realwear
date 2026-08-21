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
      validateEnvironment({ ...base, NODE_ENV: 'production' }),
    ).toThrow('Cloudinary configuration is required in production');
  });
});
