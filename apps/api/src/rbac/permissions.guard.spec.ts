import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { PermissionsGuard } from './permissions.guard';

describe('PermissionsGuard', () => {
  function context(permissions: string[]) {
    return {
      switchToHttp: () => ({
        getRequest: () => ({ user: { permissions } }),
      }),
      getHandler: () => null,
      getClass: () => null,
    } as unknown as ExecutionContext;
  }

  it('allows the union of assigned permissions', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(['contact.create']),
    } as unknown as Reflector;
    expect(
      new PermissionsGuard(reflector).canActivate(
        context(['contact.read', 'contact.create']),
      ),
    ).toBe(true);
  });

  it('rejects a missing permission with an actionable message', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(['role.assign']),
    } as unknown as Reflector;
    expect(() =>
      new PermissionsGuard(reflector).canActivate(context(['role.read'])),
    ).toThrow(ForbiddenException);
  });
});
