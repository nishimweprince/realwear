import { ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { DEVICE_ENDPOINT_KEY } from '../device-gateway/device-auth.decorator';
import { PLATFORM_ENDPOINT_KEY } from '../platform/platform-auth.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PUBLIC_KEY,
      targets,
    );
    const isDeviceEndpoint = this.reflector.getAllAndOverride<boolean>(
      DEVICE_ENDPOINT_KEY,
      targets,
    );
    const isPlatformEndpoint = this.reflector.getAllAndOverride<boolean>(
      PLATFORM_ENDPOINT_KEY,
      targets,
    );
    return isPublic || isDeviceEndpoint || isPlatformEndpoint
      ? true
      : super.canActivate(context);
  }
}
