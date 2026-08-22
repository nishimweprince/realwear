import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { Brackets, DataSource, In, IsNull, Repository } from 'typeorm';
import { assertPasswordPolicy } from '../auth/password-policy';
import { pageResponse } from '../common/dto/page-query.dto';
import {
  PlatformInvitation,
  PlatformPermission,
  PlatformRefreshSession,
  PlatformRole,
  PlatformUser,
  PlatformUserStatus,
} from '../database/entities';
import { EmailService } from '../email/email.service';
import type {
  CreatePlatformRoleDto,
  SetPlatformRolePermissionsDto,
  UpdatePlatformRoleDto,
} from './dto/platform-role.dto';
import type {
  CreatePlatformUserDto,
  PlatformUserQueryDto,
  SetPlatformUserRolesDto,
  UpdatePlatformUserDto,
} from './dto/platform-user.dto';
import { PlatformAuditService } from './platform-audit.service';
import type { AuthenticatedPlatformUser } from './platform-auth.types';
import {
  describePlatformPermission,
  PLATFORM_PERMISSION_CATALOG,
  PLATFORM_STARTER_ROLE_PERMISSIONS,
} from './platform-permission-catalog';
import { PlatformTokenService } from './platform-token.service';

@Injectable()
export class PlatformUsersService {
  constructor(
    @InjectRepository(PlatformUser)
    private readonly users: Repository<PlatformUser>,
    @InjectRepository(PlatformRole)
    private readonly roles: Repository<PlatformRole>,
    @InjectRepository(PlatformPermission)
    private readonly permissions: Repository<PlatformPermission>,
    @InjectRepository(PlatformInvitation)
    private readonly invitations: Repository<PlatformInvitation>,
    @InjectRepository(PlatformRefreshSession)
    private readonly sessions: Repository<PlatformRefreshSession>,
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    private readonly tokens: PlatformTokenService,
    private readonly email: EmailService,
    private readonly audit: PlatformAuditService,
  ) {}

  async seedCatalog() {
    return this.dataSource.transaction(async (manager) => {
      const permissionRepository = manager.getRepository(PlatformPermission);
      await permissionRepository.upsert(
        PLATFORM_PERMISSION_CATALOG.map(describePlatformPermission),
        ['key'],
      );
      const permissions = await permissionRepository.find();
      const byKey = new Map(permissions.map((item) => [item.key, item]));
      const roleRepository = manager.getRepository(PlatformRole);
      for (const [name, keys] of Object.entries(
        PLATFORM_STARTER_ROLE_PERMISSIONS,
      )) {
        let role = await roleRepository.findOne({
          where: { name, isSystem: true },
          relations: { permissions: true },
        });
        role ??= roleRepository.create({
          name,
          description:
            name === 'PlatformOwner'
              ? 'Full platform administration'
              : name === 'PlatformOperator'
                ? 'Organization lifecycle operations without destructive purge'
                : 'Read-only platform audit and operations visibility',
          isSystem: true,
          permissions: [],
        });
        role.permissions = keys.map((key) => byKey.get(key)!);
        await roleRepository.save(role);
      }
    });
  }

  async bootstrapOwner() {
    const email = this.config
      .get<string>('PLATFORM_OWNER_EMAIL')
      ?.trim()
      .toLowerCase();
    const password = this.config.get<string>('PLATFORM_OWNER_PASSWORD');
    const firstName = this.config
      .get<string>('PLATFORM_OWNER_FIRST_NAME')
      ?.trim();
    const lastName = this.config
      .get<string>('PLATFORM_OWNER_LAST_NAME')
      ?.trim();
    if (!email || !password || !firstName || !lastName) {
      throw new BadRequestException(
        'PLATFORM_OWNER_EMAIL, PLATFORM_OWNER_PASSWORD, PLATFORM_OWNER_FIRST_NAME, and PLATFORM_OWNER_LAST_NAME are required',
      );
    }
    assertPasswordPolicy(password);
    await this.seedCatalog();
    const ownerRole = await this.roles.findOneByOrFail({
      name: 'PlatformOwner',
      isSystem: true,
    });
    const existing = await this.users.findOne({
      where: { email },
      relations: { roles: true },
    });
    if (existing) {
      if (!existing.roles.some((role) => role.id === ownerRole.id)) {
        existing.roles = [...existing.roles, ownerRole];
        await this.users.save(existing);
      }
      return { id: existing.id, email: existing.email, created: false };
    }
    const user = await this.users.save(
      this.users.create({
        email,
        passwordHash: await argon2.hash(password),
        firstName,
        lastName,
        status: PlatformUserStatus.Invited,
        invitationAcceptedAt: new Date(),
        mfaSecretEncrypted: null,
        mfaEnrolledAt: null,
        lastTotpStep: null,
        lastLoginAt: null,
        disabledReason: null,
        credentialVersion: 0,
        roles: [ownerRole],
      }),
    );
    await this.audit.record({
      platformUserId: user.id,
      action: 'platform.owner.bootstrapped',
      targetType: 'platformUser',
      targetId: user.id,
    });
    return { id: user.id, email: user.email, created: true };
  }

  async list(query: PlatformUserQueryDto) {
    const builder = this.users
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.roles', 'role')
      .where('user.deletedAt IS NULL');
    if (query.status)
      builder.andWhere('user.status = :status', { status: query.status });
    if (query.search) {
      builder.andWhere(
        new Brackets((search) =>
          search
            .where('user.email ILIKE :search', { search: `%${query.search}%` })
            .orWhere('user.firstName ILIKE :search', {
              search: `%${query.search}%`,
            })
            .orWhere('user.lastName ILIKE :search', {
              search: `%${query.search}%`,
            }),
        ),
      );
    }
    const allowed = new Set([
      'email',
      'firstName',
      'lastName',
      'status',
      'createdAt',
    ]);
    const [requested, direction] = (query.sort ?? 'createdAt:desc').split(':');
    const sort = allowed.has(requested) ? requested : 'createdAt';
    const [data, total] = await builder
      .orderBy(`user.${sort}`, direction === 'asc' ? 'ASC' : 'DESC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return pageResponse(
      data.map((user) => this.presentUser(user)),
      total,
      query,
    );
  }

  async create(input: CreatePlatformUserDto, actor: AuthenticatedPlatformUser) {
    const email = input.email.trim().toLowerCase();
    if (await this.users.exists({ where: { email }, withDeleted: true })) {
      throw new ConflictException(
        'A platform user with this email already exists',
      );
    }
    const roles = await this.roles.findBy({ id: In(input.roleIds) });
    if (roles.length !== input.roleIds.length) {
      throw new NotFoundException('One or more platform roles were not found');
    }
    const issued = this.tokens.issue();
    const expiresAt = new Date(
      Date.now() +
        this.config.get<number>('PLATFORM_INVITATION_TTL_SECONDS', 86_400) *
          1000,
    );
    const result = await this.dataSource.transaction(async (manager) => {
      const user = await manager.getRepository(PlatformUser).save(
        manager.getRepository(PlatformUser).create({
          email,
          passwordHash: await argon2.hash(
            randomBytes(32).toString('base64url'),
          ),
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          status: PlatformUserStatus.Invited,
          invitationAcceptedAt: null,
          mfaSecretEncrypted: null,
          mfaEnrolledAt: null,
          lastTotpStep: null,
          lastLoginAt: null,
          disabledReason: null,
          credentialVersion: 0,
          roles,
        }),
      );
      const invitationRepository = manager.getRepository(PlatformInvitation);
      const invitation = await invitationRepository.save(
        invitationRepository.create({
          userId: user.id,
          createdByPlatformUserId: actor.id,
          tokenDigest: issued.digest,
          expiresAt,
          acceptedAt: null,
          revokedAt: null,
          lastSentAt: new Date(),
          sendCount: 1,
          latestEmailDeliveryId: null,
        }),
      );
      return { user, invitation };
    });
    const delivery = await this.email.sendPlatformInvitation({
      organizationId: null,
      userId: null,
      recipient: result.user.email,
      firstName: result.user.firstName,
      inviterName: `${actor.firstName} ${actor.lastName}`,
      token: issued.token,
      expiresAt,
      idempotencyKey: `platform-invitation:${result.invitation.id}`,
    });
    result.invitation.latestEmailDeliveryId = delivery.id;
    await this.invitations.save(result.invitation);
    await this.audit.record({
      platformUserId: actor.id,
      action: 'platform.user.invited',
      targetType: 'platformUser',
      targetId: result.user.id,
      context: { roleIds: input.roleIds, deliveryStatus: delivery.status },
    });
    return this.presentUser(result.user);
  }

  async update(
    id: string,
    input: UpdatePlatformUserDto,
    actor: AuthenticatedPlatformUser,
  ) {
    const user = await this.users.findOne({
      where: { id },
      relations: { roles: true },
    });
    if (!user) throw new NotFoundException('Platform user not found');
    if (id === actor.id && input.status === PlatformUserStatus.Disabled) {
      throw new ConflictException(
        'You cannot disable your own platform account',
      );
    }
    if (input.status === PlatformUserStatus.Active && !user.mfaEnrolledAt) {
      throw new ConflictException(
        'MFA enrollment is required before activation',
      );
    }
    if (input.status === PlatformUserStatus.Disabled) {
      await this.assertNotLastOwner(user);
      user.credentialVersion += 1;
      await this.sessions.update(
        { userId: user.id, revokedAt: IsNull() },
        { revokedAt: new Date() },
      );
    }
    if (input.firstName) user.firstName = input.firstName.trim();
    if (input.lastName) user.lastName = input.lastName.trim();
    if (input.status) user.status = input.status;
    if (input.disabledReason !== undefined) {
      user.disabledReason = input.disabledReason.trim() || null;
    }
    await this.users.save(user);
    await this.audit.record({
      platformUserId: actor.id,
      action: 'platform.user.updated',
      targetType: 'platformUser',
      targetId: user.id,
      context: { status: user.status },
    });
    return this.presentUser(user);
  }

  async setRoles(
    id: string,
    input: SetPlatformUserRolesDto,
    actor: AuthenticatedPlatformUser,
  ) {
    const user = await this.users.findOne({
      where: { id },
      relations: { roles: true },
    });
    if (!user) throw new NotFoundException('Platform user not found');
    const roles = await this.roles.findBy({ id: In(input.roleIds) });
    if (roles.length !== input.roleIds.length) {
      throw new NotFoundException('One or more platform roles were not found');
    }
    const removesOwner =
      user.roles.some((role) => role.name === 'PlatformOwner') &&
      !roles.some((role) => role.name === 'PlatformOwner');
    if (removesOwner) await this.assertNotLastOwner(user);
    user.roles = roles;
    user.credentialVersion += 1;
    await this.users.save(user);
    await this.sessions.update(
      { userId: user.id, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    await this.audit.record({
      platformUserId: actor.id,
      action: 'platform.user.roles_updated',
      targetType: 'platformUser',
      targetId: user.id,
      context: { roleIds: input.roleIds },
    });
    return this.presentUser(user);
  }

  listPermissions() {
    return this.permissions.find({ order: { resource: 'ASC', action: 'ASC' } });
  }

  listRoles() {
    return this.roles.find({ order: { isSystem: 'DESC', name: 'ASC' } });
  }

  async createRole(
    input: CreatePlatformRoleDto,
    actor: AuthenticatedPlatformUser,
  ) {
    if (await this.roles.exists({ where: { name: input.name.trim() } })) {
      throw new ConflictException(
        'A platform role with this name already exists',
      );
    }
    const role = await this.roles.save(
      this.roles.create({
        name: input.name.trim(),
        description: input.description.trim(),
        isSystem: false,
        permissions: [],
      }),
    );
    await this.audit.record({
      platformUserId: actor.id,
      action: 'platform.role.created',
      targetType: 'platformRole',
      targetId: role.id,
    });
    return role;
  }

  async updateRole(
    id: string,
    input: UpdatePlatformRoleDto,
    actor: AuthenticatedPlatformUser,
  ) {
    const role = await this.roles.findOneBy({ id });
    if (!role) throw new NotFoundException('Platform role not found');
    if (role.isSystem && input.name && input.name !== role.name) {
      throw new ConflictException('Starter platform roles cannot be renamed');
    }
    if (input.name) role.name = input.name.trim();
    if (input.description !== undefined)
      role.description = input.description.trim();
    await this.roles.save(role);
    await this.audit.record({
      platformUserId: actor.id,
      action: 'platform.role.updated',
      targetType: 'platformRole',
      targetId: role.id,
    });
    return role;
  }

  async setRolePermissions(
    id: string,
    input: SetPlatformRolePermissionsDto,
    actor: AuthenticatedPlatformUser,
  ) {
    const role = await this.roles.findOneBy({ id });
    if (!role) throw new NotFoundException('Platform role not found');
    const permissions = input.permissionIds.length
      ? await this.permissions.findBy({ id: In(input.permissionIds) })
      : [];
    if (permissions.length !== input.permissionIds.length) {
      throw new NotFoundException(
        'One or more platform permissions were not found',
      );
    }
    role.permissions = permissions;
    await this.roles.save(role);
    const assigned = await this.users
      .createQueryBuilder('user')
      .innerJoin('user.roles', 'role', 'role.id = :roleId', { roleId: role.id })
      .getMany();
    if (assigned.length) {
      await this.users
        .createQueryBuilder()
        .update()
        .set({ credentialVersion: () => '"credentialVersion" + 1' })
        .where('id IN (:...ids)', { ids: assigned.map((user) => user.id) })
        .execute();
      await this.sessions.update(
        { userId: In(assigned.map((user) => user.id)), revokedAt: IsNull() },
        { revokedAt: new Date() },
      );
    }
    await this.audit.record({
      platformUserId: actor.id,
      action: 'platform.role.permissions_updated',
      targetType: 'platformRole',
      targetId: role.id,
      context: { permissionIds: input.permissionIds },
    });
    return role;
  }

  private presentUser(user: PlatformUser) {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      status: user.status,
      invitationAcceptedAt: user.invitationAcceptedAt,
      mfaEnrolledAt: user.mfaEnrolledAt,
      lastLoginAt: user.lastLoginAt,
      disabledReason: user.disabledReason,
      roles: user.roles.map((role) => ({ id: role.id, name: role.name })),
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  private async assertNotLastOwner(user: PlatformUser) {
    if (!user.roles.some((role) => role.name === 'PlatformOwner')) return;
    const otherOwners = await this.users
      .createQueryBuilder('user')
      .innerJoin('user.roles', 'role')
      .where('role.name = :name', { name: 'PlatformOwner' })
      .andWhere('user.id != :id', { id: user.id })
      .andWhere('user.status = :status', { status: PlatformUserStatus.Active })
      .andWhere('user.deletedAt IS NULL')
      .getCount();
    if (!otherOwners) {
      throw new ConflictException('The last active platform owner must remain');
    }
  }
}
