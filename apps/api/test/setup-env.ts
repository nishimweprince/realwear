process.env.NODE_ENV = 'test';
process.env.PORT = '3001';
process.env.WEB_ORIGIN = 'http://localhost:5173';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://consultation:consultation@localhost:5432/consultation_test';
process.env.JWT_ACCESS_SECRET =
  'test-access-secret-that-is-at-least-32-characters';
process.env.JWT_REFRESH_SECRET =
  'test-refresh-secret-that-is-also-at-least-32-characters';
process.env.DEVICE_JWT_SECRET =
  'test-device-secret-that-is-also-at-least-32-characters';
// Gateway e2e coverage exercises direct in-process dispatch and must not wait
// for a developer machine's optional Redis service.
process.env.REDIS_URL = '';
process.env.JWT_ACCESS_TTL = '15m';
process.env.JWT_REFRESH_TTL = '7d';
process.env.AUTH_TOKEN_SECRET =
  'test-auth-token-secret-that-is-at-least-32-characters';
process.env.EMAIL_PROVIDER = 'fake';
process.env.EMAIL_FROM = 'FIELDLINE <no-reply@fieldline.test>';
process.env.APP_PUBLIC_URL = 'http://localhost:5173';
process.env.USER_INVITATION_TTL_SECONDS = '259200';
process.env.PASSWORD_RESET_TTL_SECONDS = '1800';
process.env.MEDIA_PROVIDER = 'fake';
process.env.ASSET_PROVIDER = 'fake';
process.env.RECORDING_STAGING_DIR = '/tmp/realwear-e2e-recordings';
process.env.RECORDING_UPLOAD_CHUNK_BYTES = '5242880';
process.env.RECORDING_MAX_ATTEMPTS = '3';
