import { ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { DEVICE_ENDPOINT_KEY } from './device-auth.decorator';

@Injectable()
export class DeviceAuthGuard extends AuthGuard('device-jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
      return true;
    }
    return this.reflector.getAllAndOverride<boolean>(
      DEVICE_ENDPOINT_KEY,
      targets,
    )
      ? super.canActivate(context)
      : true;
  }
}
