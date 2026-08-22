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
process.env.PLATFORM_JWT_ACCESS_SECRET =
  'test-platform-access-secret-at-least-32-characters';
process.env.PLATFORM_JWT_REFRESH_SECRET =
  'test-platform-refresh-secret-at-least-32-characters';
process.env.PLATFORM_AUTH_TOKEN_SECRET =
  'test-platform-token-secret-at-least-32-characters';
process.env.PLATFORM_MFA_ENCRYPTION_KEY =
  'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=';
process.env.PLATFORM_JWT_ACCESS_TTL = '5m';
process.env.PLATFORM_JWT_REFRESH_TTL = '24h';
process.env.PLATFORM_MFA_CHALLENGE_TTL_SECONDS = '300';
process.env.PLATFORM_INVITATION_TTL_SECONDS = '86400';
process.env.ORGANIZATION_PURGE_GRACE_DAYS = '30';
process.env.PLATFORM_OWNER_EMAIL = 'owner@fieldline.test';
process.env.PLATFORM_OWNER_PASSWORD = 'PlatformOwnerPassword123!';
process.env.PLATFORM_OWNER_FIRST_NAME = 'Casey';
process.env.PLATFORM_OWNER_LAST_NAME = 'Owner';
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
