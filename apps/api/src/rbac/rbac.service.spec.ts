import { NotFoundException } from '@nestjs/common';
import type { Repository, DataSource } from 'typeorm';
import type { Permission, Role, User } from '../database/entities';
import { PERMISSION_CATALOG } from './permission-catalog';
import { RbacService } from './rbac.service';

function buildService(rolesOverrides: Partial<Repository<Role>> = {}) {
  const permissionRows = PERMISSION_CATALOG.map(
    (key, index) => ({ id: `permission-${index}`, key }) as Permission,
  );
  const role = {
    id: 'role-1',
    organizationId: 'org-1',
    permissions: [],
  } as unknown as Role;
  const roles = {
    findOne: jest.fn().mockResolvedValue(role),
    save: jest.fn().mockImplementation((input: Role) => input),
    ...rolesOverrides,
  } as unknown as Repository<Role>;
  const permissions = {
    findBy: jest.fn().mockResolvedValue(permissionRows),
  } as unknown as Repository<Permission>;
  const service = new RbacService(
    permissions,
    roles,
    {} as Repository<User>,
    {} as DataSource,
  );
  return { service, role, roles, permissions, permissionRows };
}

describe('RbacService.setPermissions', () => {
  it('assigns every catalog permission to a role', async () => {
    const { service, permissionRows } = buildService();

    const saved = await service.setPermissions('org-1', 'role-1', {
      permissionIds: permissionRows.map((permission) => permission.id),
    });

    expect(saved.permissions).toHaveLength(PERMISSION_CATALOG.length);
    expect(
      new Set(saved.permissions.map((permission) => permission.key)),
    ).toEqual(new Set(PERMISSION_CATALOG));
  });

  it('rejects assignment when a requested permission id is unknown', async () => {
    const { service, permissions } = buildService();
    (permissions.findBy as jest.Mock).mockResolvedValueOnce([]);

    await expect(
      service.setPermissions('org-1', 'role-1', {
        permissionIds: ['missing-permission'],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
