import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedPlatformUser } from './platform-auth.types';
import { REQUIRED_PLATFORM_PERMISSIONS_KEY } from './platform-permissions.decorator';
import { PlatformAuditService } from './platform-audit.service';

@Injectable()
export class PlatformPermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly audit: PlatformAuditService,
  ) {}

  async canActivate(context: ExecutionContext) {
    const required = this.reflector.getAllAndOverride<string[]>(
      REQUIRED_PLATFORM_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required?.length) return true;
    const request = context.switchToHttp().getRequest<{
      user?: AuthenticatedPlatformUser;
      method?: string;
      originalUrl?: string;
      ip?: string;
      get?: (name: string) => string | undefined;
    }>();
    const effective = new Set(request.user?.permissions ?? []);
    const missing = required.filter((key) => !effective.has(key));
    if (missing.length) {
      await this.audit.record({
        platformUserId: request.user?.id,
        action: 'platform.permission_denied',
        targetType: 'apiRoute',
        targetId: request.originalUrl?.slice(0, 160),
        ip: request.ip,
        userAgent: request.get?.('user-agent'),
        context: {
          method: request.method,
          missingPermissions: missing,
        },
      });
      throw new ForbiddenException(
        'Missing platform permission: ' + missing.join(', '),
      );
    }
    return true;
  }
}
