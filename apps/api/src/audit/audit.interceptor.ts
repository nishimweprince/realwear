import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { Observable, tap } from 'rxjs';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { AuthenticatedDevice } from '../device-gateway/device-auth.types';
import { AuditService } from './audit.service';

type AuthenticatedRequest = Request & {
  user?: AuthenticatedUser | AuthenticatedDevice;
};

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (
      !request.user ||
      'principalType' in request.user ||
      !['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)
    ) {
      return next.handle();
    }

    return next.handle().pipe(
      tap((result: unknown) => {
        const segments = request.path.split('/').filter(Boolean);
        const resourceIndex = segments[0] === 'api' ? 2 : 0;
        const targetType = segments[resourceIndex] ?? 'unknown';
        const routeId = segments[resourceIndex + 1];
        const resultId =
          result && typeof result === 'object' && 'id' in result
            ? String(result.id)
            : null;
        void this.audit.record({
          organizationId: request.user!.organizationId,
          actorUserId: request.user!.id,
          action: request.method.toLowerCase() + '.' + targetType,
          targetType,
          targetId: routeId && routeId !== 'current' ? routeId : resultId,
          ip: request.ip,
          userAgent: request.get('user-agent'),
          context: { route: request.path },
        });
      }),
    );
  }
}
