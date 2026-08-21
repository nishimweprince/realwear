import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { AuthenticatedDevice } from './device-auth.types';

export const DEVICE_ENDPOINT_KEY = 'deviceEndpoint';
export const DeviceEndpoint = () => SetMetadata(DEVICE_ENDPOINT_KEY, true);

export const CurrentDevice = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedDevice =>
    context.switchToHttp().getRequest<{ user: AuthenticatedDevice }>().user,
);
