import {
  ConflictException,
  Injectable,
  NotFoundException,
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

@Injectable()
export class RbacService {
  constructor(
    @InjectRepository(Permission)
    private readonly permissions: Repository<Permission>,
    @InjectRepository(Role) private readonly roles: Repository<Role>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
  ) {}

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
