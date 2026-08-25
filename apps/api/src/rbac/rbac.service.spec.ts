import { NotFoundException } from '@nestjs/common';
import type { Repository, DataSource } from 'typeorm';
import type { Permission, Role, User } from '../database/entities';
import {
  PERMISSION_CATALOG,
  STARTER_ROLE_PERMISSIONS,
} from './permission-catalog';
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

describe('RbacService.reconcileCatalog', () => {
  function catalogPermissions() {
    return PERMISSION_CATALOG.map(
      (key, index) => ({ id: `permission-${index}`, key }) as Permission,
    );
  }

  it('grants a pre-existing OrgAdmin role any starter permission it predates, without touching other permissions', async () => {
    const allPermissions = catalogPermissions();
    const byKey = new Map(allPermissions.map((p) => [p.key, p]));
    // Simulates an org onboarded before "message.read" existed in the catalog.
    const staleOrgAdmin = {
      id: 'role-org-admin',
      organizationId: 'org-old',
      name: 'OrgAdmin',
      isSystem: true,
      permissions: STARTER_ROLE_PERMISSIONS.OrgAdmin.filter(
        (key) => key !== 'message.read',
      ).map((key) => byKey.get(key)!),
    } as unknown as Role;
    const upsert = jest.fn().mockResolvedValue(undefined);
    const save = jest.fn().mockImplementation((input: Role) => input);
    const permissions = {
      upsert,
      find: jest.fn().mockResolvedValue(allPermissions),
    } as unknown as Repository<Permission>;
    const roles = {
      find: jest.fn().mockResolvedValue([staleOrgAdmin]),
      save,
    } as unknown as Repository<Role>;
    const service = new RbacService(
      permissions,
      roles,
      {} as Repository<User>,
      {} as DataSource,
    );

    await service.reconcileCatalog();

    expect(upsert).toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(1);
    const savedKeys = new Set(
      staleOrgAdmin.permissions.map((permission) => permission.key),
    );
    expect(savedKeys).toEqual(new Set(STARTER_ROLE_PERMISSIONS.OrgAdmin));
  });

  it('does not resave a system role that already has every starter permission', async () => {
    const allPermissions = catalogPermissions();
    const byKey = new Map(allPermissions.map((p) => [p.key, p]));
    const upToDateViewer = {
      id: 'role-viewer',
      organizationId: 'org-new',
      name: 'Viewer',
      isSystem: true,
      permissions: STARTER_ROLE_PERMISSIONS.Viewer.map((key) =>
        byKey.get(key)!,
      ),
    } as unknown as Role;
    const save = jest.fn();
    const permissions = {
      upsert: jest.fn().mockResolvedValue(undefined),
      find: jest.fn().mockResolvedValue(allPermissions),
    } as unknown as Repository<Permission>;
    const roles = {
      find: jest.fn().mockResolvedValue([upToDateViewer]),
      save,
    } as unknown as Repository<Role>;
    const service = new RbacService(
      permissions,
      roles,
      {} as Repository<User>,
      {} as DataSource,
    );

    await service.reconcileCatalog();

    expect(save).not.toHaveBeenCalled();
  });
});
