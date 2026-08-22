import { SetMetadata } from '@nestjs/common';

export const REQUIRED_PLATFORM_PERMISSIONS_KEY = 'requiredPlatformPermissions';
export const RequirePlatformPermissions = (...permissions: string[]) =>
  SetMetadata(REQUIRED_PLATFORM_PERMISSIONS_KEY, permissions);
