import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Permission, Role, User, UserStatus } from '../database/entities';
import {
  CreateRoleDto,
  SetPermissionsDto,
  SetUserRolesDto,
  UpdateRoleDto,
} from './dto/role.dto';
import {
  describePermission,
  PERMISSION_CATALOG,
  STARTER_ROLE_PERMISSIONS,
} from './permission-catalog';

@Injectable()
export class RbacService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RbacService.name);

  constructor(
    @InjectRepository(Permission)
    private readonly permissions: Repository<Permission>,
    @InjectRepository(Role) private readonly roles: Repository<Role>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
  ) {}

  async onApplicationBootstrap() {
    try {
      await this.reconcileCatalog();
    } catch (error) {
      this.logger.error('Permission catalog reconciliation failed', error);
    }
  }

  /**
   * Existing organizations only get a starter role's permissions as they
   * stood when that organization was onboarded (see
   * OrganizationsService.onboard). When PERMISSION_CATALOG grows, this keeps
   * every organization's system roles (OrgAdmin/Operator/Viewer) in sync by
   * additively granting the newly catalogued starter permissions — it never
   * revokes a permission, so manual grants on a starter role are preserved.
   */
  async reconcileCatalog() {
    await this.permissions.upsert(PERMISSION_CATALOG.map(describePermission), [
      'key',
    ]);
    const catalog = await this.permissions.find();
    const byKey = new Map(
      catalog.map((permission) => [permission.key, permission]),
    );
    const systemRoles = await this.roles.find({
      where: { isSystem: true },
      relations: { permissions: true },
    });
    for (const role of systemRoles) {
      const starterKeys = STARTER_ROLE_PERMISSIONS[role.name];
      if (!starterKeys) continue;
      const existingIds = new Set(
        role.permissions.map((permission) => permission.id),
      );
      const missing = starterKeys
        .map((key) => byKey.get(key))
        .filter(
          (permission): permission is Permission =>
            permission !== undefined && !existingIds.has(permission.id),
        );
      if (missing.length === 0) continue;
      role.permissions = [...role.permissions, ...missing];
      await this.roles.save(role);
      this.logger.log(
        `Granted ${missing.length} new permission(s) to ${role.name} in organization ${role.organizationId}`,
      );
    }
  }

  listPermissions() {
    return this.permissions.find({ order: { resource: 'ASC', action: 'ASC' } });
  }

  async listRoles(organizationId: string) {
    const roles = await this.roles
      .createQueryBuilder('role')
      .loadRelationCountAndMap('role.permissionCount', 'role.permissions')
      .where('role.organizationId = :organizationId', { organizationId })
      .orderBy('role.isSystem', 'DESC')
      .addOrderBy('role.name', 'ASC')
      .getMany();
    return roles as Array<Role & { permissionCount: number }>;
  }

  async getRole(organizationId: string, id: string) {
    const role = await this.roles.findOne({ where: { id, organizationId } });
    if (!role) throw new NotFoundException('Role not found');
    return role;
  }

  async createRole(organizationId: string, input: CreateRoleDto) {
    if (
      await this.roles.exists({
        where: { organizationId, name: input.name.trim() },
      })
    ) {
      throw new ConflictException('A role with this name already exists');
    }
    return this.roles.save(
      this.roles.create({
        organizationId,
        name: input.name.trim(),
        description: input.description.trim(),
        isSystem: false,
        permissions: [],
      }),
    );
  }

  async updateRole(organizationId: string, id: string, input: UpdateRoleDto) {
    const role = await this.getRole(organizationId, id);
    if (role.isSystem && input.name && input.name !== role.name) {
      throw new ConflictException('Starter roles cannot be renamed');
    }
    if (input.name) role.name = input.name.trim();
    if (input.description !== undefined) {
      role.description = input.description.trim();
    }
    return this.roles.save(role);
  }

  async removeRole(organizationId: string, id: string) {
    const role = await this.getRole(organizationId, id);
    if (role.isSystem) {
      throw new ConflictException('Starter roles cannot be deleted');
    }
    await this.roles.softRemove(role);
  }

  async setPermissions(
    organizationId: string,
    id: string,
    input: SetPermissionsDto,
  ) {
    const role = await this.getRole(organizationId, id);
    const permissions = input.permissionIds.length
      ? await this.permissions.findBy({ id: In(input.permissionIds) })
      : [];
    if (permissions.length !== input.permissionIds.length) {
      throw new NotFoundException('One or more permissions were not found');
    }
    role.permissions = permissions;
    return this.roles.save(role);
  }

  async setUserRoles(
    organizationId: string,
    userId: string,
    input: SetUserRolesDto,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const user = await manager.getRepository(User).findOne({
        where: { id: userId, organizationId },
        relations: { roles: true },
      });
      if (!user) throw new NotFoundException('User not found');
      const roles = input.roleIds.length
        ? await manager.getRepository(Role).findBy({
            id: In(input.roleIds),
            organizationId,
          })
        : [];
      if (roles.length !== input.roleIds.length) {
        throw new NotFoundException('One or more roles were not found');
      }
      const removesAdmin =
        user.status === UserStatus.Active &&
        user.roles.some((role) => role.name === 'OrgAdmin') &&
        !roles.some((role) => role.name === 'OrgAdmin');
      if (removesAdmin) {
        const otherAdmins = await manager
          .getRepository(User)
          .createQueryBuilder('user')
          .innerJoin('user.roles', 'role')
          .where('user.organizationId = :organizationId', { organizationId })
          .andWhere('user.id != :userId', { userId })
          .andWhere('user.status = :status', { status: UserStatus.Active })
          .andWhere('user.deletedAt IS NULL')
          .andWhere('role.name = :roleName', { roleName: 'OrgAdmin' })
          .getCount();
        if (otherAdmins === 0) {
          throw new ConflictException(
            'The last active organization administrator cannot lose that role',
          );
        }
      }
      user.roles = roles;
      await manager.getRepository(User).save(user);
      return manager.getRepository(User).findOne({
        where: { id: user.id, organizationId },
        relations: { roles: true },
      });
    });
  }
}
