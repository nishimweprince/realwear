import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { PlatformPermissionsGuard } from './platform-permissions.guard';
import type {
  PlatformAuditService,
  RecordPlatformAuditInput,
} from './platform-audit.service';

describe('PlatformPermissionsGuard', () => {
  let recorded: RecordPlatformAuditInput | undefined;
  const audit = {
    record: jest.fn((input: RecordPlatformAuditInput) => {
      recorded = input;
      return Promise.resolve();
    }),
  };
  const reflector = { getAllAndOverride: jest.fn() };
  const request = {
    user: {
      id: 'platform-user',
      permissions: ['tenant.read'],
    },
    method: 'POST',
    originalUrl: '/api/v1/platform/tenants',
    ip: '127.0.0.1',
    get: () => 'jest',
  };
  const context = {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;

  beforeEach(() => {
    jest.clearAllMocks();
    recorded = undefined;
  });

  it('allows only permissions from the platform principal', async () => {
    reflector.getAllAndOverride.mockReturnValue(['tenant.read']);
    const guard = new PlatformPermissionsGuard(
      reflector as unknown as Reflector,
      audit as unknown as PlatformAuditService,
    );
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('denies and audits missing platform permissions', async () => {
    reflector.getAllAndOverride.mockReturnValue(['tenant.delete']);
    const guard = new PlatformPermissionsGuard(
      reflector as unknown as Reflector,
      audit as unknown as PlatformAuditService,
    );
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(audit.record).toHaveBeenCalledTimes(1);
    if (!recorded) throw new Error('Expected a platform audit record');
    expect(recorded.platformUserId).toBe('platform-user');
    expect(recorded.action).toBe('platform.permission_denied');
    expect(recorded.context?.missingPermissions).toEqual(['tenant.delete']);
  });
});
