import { ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { PLATFORM_ENDPOINT_KEY } from './platform-auth.decorator';

@Injectable()
export class PlatformAuthGuard extends AuthGuard('platform-jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const targets = [context.getHandler(), context.getClass()];
    const isPlatform = this.reflector.getAllAndOverride<boolean>(
      PLATFORM_ENDPOINT_KEY,
      targets,
    );
    if (!isPlatform) return true;
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PUBLIC_KEY,
      targets,
    );
    return isPublic ? true : super.canActivate(context);
  }
}
