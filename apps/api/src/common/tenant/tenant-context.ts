import {
  Inject,
  Injectable,
  Scope,
  UnauthorizedException,
} from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../../auth/auth.types';

type TenantRequest = Request & { user?: AuthenticatedUser };

@Injectable({ scope: Scope.REQUEST })
export class TenantContext {
  constructor(@Inject(REQUEST) private readonly request: TenantRequest) {}

  get organizationId(): string {
    const organizationId = this.request.user?.organizationId;
    if (!organizationId) {
      throw new UnauthorizedException('Organization context is unavailable');
    }
    return organizationId;
  }

  get actorUserId(): string | null {
    return this.request.user?.id ?? null;
  }
}
