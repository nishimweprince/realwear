import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { AuthenticatedPlatformUser } from './platform-auth.types';

export const PLATFORM_ENDPOINT_KEY = 'platformEndpoint';
export const PlatformEndpoint = () => SetMetadata(PLATFORM_ENDPOINT_KEY, true);

export const CurrentPlatformUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<{ user: AuthenticatedPlatformUser }>()
      .user,
);
