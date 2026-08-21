import { UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { TenantContext } from './tenant-context';

describe('TenantContext', () => {
  it('derives the organization from the authenticated request only', () => {
    const request = {
      user: { id: 'user-1', organizationId: 'org-1' },
    } as unknown as Request;
    const tenant = new TenantContext(request as never);
    expect(tenant.organizationId).toBe('org-1');
    expect(tenant.actorUserId).toBe('user-1');
  });

  it('does not accept an organization without an authenticated session', () => {
    const tenant = new TenantContext({} as Request as never);
    expect(() => tenant.organizationId).toThrow(UnauthorizedException);
  });
});
