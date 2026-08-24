import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import {
  Brackets,
  DataSource,
  In,
  IsNull,
  type EntityManager,
  Repository,
} from 'typeorm';
import { AuthTokenService } from '../auth/auth-token.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { AuditService } from '../audit/audit.service';
import { PageQueryDto, pageResponse } from '../common/dto/page-query.dto';
import {
  EmailDelivery,
  EmailDeliveryStatus,
  Organization,
  PasswordResetToken,
  RefreshSession,
  Role,
  User,
  UserInvitation,
  UserStatus,
} from '../database/entities';
import { EmailService } from '../email/email.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { MessagingGatewayService } from '../messaging/messaging-gateway.service';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(UserInvitation)
    private readonly invitations: Repository<UserInvitation>,
    @InjectRepository(EmailDelivery)
    private readonly deliveries: Repository<EmailDelivery>,
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    private readonly tokens: AuthTokenService,
    private readonly email: EmailService,
    private readonly audit: AuditService,
    private readonly messagingGateway: MessagingGatewayService,
  ) {}

  async list(organizationId: string, query: PageQueryDto) {
    const builder = this.users
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.roles', 'role')
      .where('user.organizationId = :organizationId', { organizationId })
      .andWhere('user.deletedAt IS NULL');
    if (query.search) {
      builder.andWhere(
        new Brackets((search) => {
          search
            .where('user.firstName ILIKE :search', {
              search: `%${query.search}%`,
            })
            .orWhere('user.lastName ILIKE :search', {
              search: `%${query.search}%`,
            })
            .orWhere('user.email ILIKE :search', {
              search: `%${query.search}%`,
            });
        }),
      );
    }
    const filters = this.parseFilters(query.filter, ['status']);
    if (filters.status) {
      builder.andWhere('user.status = :status', { status: filters.status });
    }
    const allowedSort = new Set([
      'firstName',
      'lastName',
      'email',
      'status',
      'createdAt',
    ]);
    const [field, requestedDirection] = (query.sort ?? 'createdAt:desc').split(
      ':',
    );
    const sort = allowedSort.has(field) ? field : 'createdAt';
    const direction = requestedDirection === 'asc' ? 'ASC' : 'DESC';
    const [users, total] = await builder
      .orderBy(`user.${sort}`, direction)
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    const invitationStates = await this.invitationStates(users);
    return pageResponse(
      users.map((user) => ({
        ...user,
        invitation: invitationStates.get(user.id) ?? null,
      })),
      total,
      query,
    );
  }

  async create(
    organizationId: string,
    input: CreateUserDto,
    actor: AuthenticatedUser,
  ) {
    const normalizedEmail = input.email.toLowerCase().trim();
    const issued = this.tokens.issue();
    const expiresAt = this.expiresAt('USER_INVITATION_TTL_SECONDS', 259_200);
    const result = await this.dataSource.transaction(async (manager) => {
      const existing = await manager
        .getRepository(User)
        .createQueryBuilder('user')
        .withDeleted()
        .where('user.organizationId = :organizationId', { organizationId })
        .andWhere('lower(user.email) = :email', { email: normalizedEmail })
        .getOne();
      if (existing) {
        throw new ConflictException(
          existing.deletedAt
            ? 'A deleted user already owns this email address'
            : existing.status === UserStatus.Invited
              ? 'This user is already invited; resend the invitation instead'
              : 'A user with this email already exists',
        );
      }
      const roles = await manager.getRepository(Role).findBy({
        id: In(input.roleIds),
        organizationId,
      });
      if (roles.length !== input.roleIds.length) {
        throw new NotFoundException('One or more roles were not found');
      }
      const organization = await manager
        .getRepository(Organization)
        .findOneBy({ id: organizationId });
      if (!organization) throw new NotFoundException('Organization not found');
      const userRepository = manager.getRepository(User);
      const user = await userRepository.save(
        userRepository.create({
          organizationId,
          email: normalizedEmail,
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          status: UserStatus.Invited,
          passwordHash: await argon2.hash(
            randomBytes(32).toString('base64url'),
          ),
          lastLoginAt: null,
          activatedAt: null,
          credentialVersion: 0,
          roles,
        }),
      );
      const invitationRepository = manager.getRepository(UserInvitation);
      const invitation = await invitationRepository.save(
        invitationRepository.create({
          organizationId,
          userId: user.id,
          createdByUserId: actor.id,
          tokenDigest: issued.digest,
          expiresAt,
          acceptedAt: null,
          revokedAt: null,
          lastSentAt: new Date(),
          sendCount: 1,
          latestEmailDeliveryId: null,
        }),
      );
      return { user, invitation, roles, organization };
    });

    await this.audit.record({
      organizationId,
      actorUserId: actor.id,
      action: 'user.invited',
      targetType: 'user',
      targetId: result.user.id,
      context: { invitationId: result.invitation.id },
    });
    const delivery = await this.email.sendInvitation({
      organizationId,
      userId: result.user.id,
      recipient: result.user.email,
      firstName: result.user.firstName,
      inviterName: `${actor.firstName} ${actor.lastName}`,
      organizationName: result.organization.name,
      workspaceSlug: result.organization.slug,
      roleNames: result.roles.map((role) => role.name),
      token: issued.token,
      expiresAt,
      idempotencyKey: this.invitationIdempotencyKey(result.invitation),
    });
    result.invitation.latestEmailDeliveryId = delivery.id;
    await this.invitations.save(result.invitation);
    await this.recordInvitationDelivery(
      actor,
      result.user,
      result.invitation,
      delivery,
    );
    return {
      ...this.presentUser(result.user),
      invitation: this.presentInvitation(result.invitation, delivery),
    };
  }

  async resendInvitation(
    organizationId: string,
    userId: string,
    actor: AuthenticatedUser,
  ) {
    const issued = this.tokens.issue();
    const expiresAt = this.expiresAt('USER_INVITATION_TTL_SECONDS', 259_200);
    const result = await this.dataSource.transaction(async (manager) => {
      const user = await manager.getRepository(User).findOne({
        where: { id: userId, organizationId },
        relations: { roles: true, organization: true },
      });
      if (!user) throw new NotFoundException('User not found');
      if (user.status !== UserStatus.Invited) {
        throw new ConflictException('Only invited users can be re-invited');
      }
      await manager
        .getRepository(UserInvitation)
        .update(
          { userId, organizationId, acceptedAt: IsNull(), revokedAt: IsNull() },
          { revokedAt: new Date() },
        );
      const previousCount = await manager.getRepository(UserInvitation).count({
        where: { userId, organizationId },
        withDeleted: true,
      });
      const invitationRepository = manager.getRepository(UserInvitation);
      const invitation = await invitationRepository.save(
        invitationRepository.create({
          organizationId,
          userId,
          createdByUserId: actor.id,
          tokenDigest: issued.digest,
          expiresAt,
          acceptedAt: null,
          revokedAt: null,
          lastSentAt: new Date(),
          sendCount: previousCount + 1,
          latestEmailDeliveryId: null,
        }),
      );
      return { user, invitation };
    });
    const delivery = await this.email.sendInvitation({
      organizationId,
      userId,
      recipient: result.user.email,
      firstName: result.user.firstName,
      inviterName: `${actor.firstName} ${actor.lastName}`,
      organizationName: result.user.organization.name,
      workspaceSlug: result.user.organization.slug,
      roleNames: result.user.roles.map((role) => role.name),
      token: issued.token,
      expiresAt,
      idempotencyKey: this.invitationIdempotencyKey(result.invitation),
    });
    result.invitation.latestEmailDeliveryId = delivery.id;
    await this.invitations.save(result.invitation);
    await this.audit.record({
      organizationId,
      actorUserId: actor.id,
      action: 'user.invitation_resent',
      targetType: 'user',
      targetId: userId,
      context: {
        invitationId: result.invitation.id,
        deliveryStatus: delivery.status,
      },
    });
    await this.recordInvitationDelivery(
      actor,
      result.user,
      result.invitation,
      delivery,
    );
    return this.presentInvitation(result.invitation, delivery);
  }

  async revokeInvitation(
    organizationId: string,
    userId: string,
    actor: AuthenticatedUser,
  ) {
    const user = await this.get(organizationId, userId);
    if (user.status !== UserStatus.Invited) {
      throw new ConflictException(
        'Only invited users have invitations to revoke',
      );
    }
    const result = await this.invitations.update(
      { userId, organizationId, acceptedAt: IsNull(), revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    if (!result.affected) {
      throw new ConflictException('No active invitation remains');
    }
    await this.audit.record({
      organizationId,
      actorUserId: actor.id,
      action: 'user.invitation_revoked',
      targetType: 'user',
      targetId: userId,
    });
    return { status: 'revoked' as const };
  }

  async get(organizationId: string, id: string) {
    const user = await this.users.findOne({
      where: { id, organizationId },
      relations: { roles: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async update(
    organizationId: string,
    id: string,
    input: UpdateUserDto,
    actor: AuthenticatedUser,
  ) {
    if (id === actor.id && input.status === UserStatus.Disabled) {
      throw new ConflictException('You cannot disable your own account');
    }
    const result = await this.dataSource.transaction(async (manager) => {
      const user = await manager.getRepository(User).findOne({
        where: { id, organizationId },
        relations: { roles: true },
      });
      if (!user) throw new NotFoundException('User not found');
      let auditAction: string | null = null;
      if (input.status && input.status !== user.status) {
        if (input.status === UserStatus.Invited) {
          throw new ConflictException(
            'Invitation status can only be set by the invitation workflow',
          );
        }
        if (input.status === UserStatus.Active && !user.activatedAt) {
          throw new ConflictException(
            'An invited user must activate their account from the invitation',
          );
        }
        if (input.status === UserStatus.Disabled) {
          await this.assertNotLastOrgAdmin(manager, organizationId, id);
          await this.invalidateAccount(manager, organizationId, user);
          auditAction = 'user.disabled';
        } else if (input.status === UserStatus.Active) {
          user.credentialVersion += 1;
          auditAction = 'user.reenabled';
        }
        user.status = input.status;
      }
      if (input.firstName) user.firstName = input.firstName.trim();
      if (input.lastName) user.lastName = input.lastName.trim();
      return {
        user: await manager.getRepository(User).save(user),
        auditAction,
      };
    });
    if (result.auditAction) {
      await this.audit.record({
        organizationId,
        actorUserId: actor.id,
        action: result.auditAction,
        targetType: 'user',
        targetId: id,
      });
    }
    if (result.auditAction === 'user.disabled') {
      this.messagingGateway.disconnectUser(id, 'account_disabled');
    }
    return result.user;
  }

  async remove(organizationId: string, id: string, actorUserId: string) {
    if (id === actorUserId) {
      throw new ConflictException('You cannot delete your own account');
    }
    await this.dataSource.transaction(async (manager) => {
      const user = await manager.getRepository(User).findOne({
        where: { id, organizationId },
        relations: { roles: true },
      });
      if (!user) throw new NotFoundException('User not found');
      await this.assertNotLastOrgAdmin(manager, organizationId, id);
      await this.invalidateAccount(manager, organizationId, user);
      await manager.getRepository(User).softRemove(user);
    });
    this.messagingGateway.disconnectUser(id, 'account_deleted');
  }

  private async invalidateAccount(
    manager: EntityManager,
    organizationId: string,
    user: User,
  ) {
    user.credentialVersion += 1;
    const now = new Date();
    await manager
      .getRepository(RefreshSession)
      .update({ userId: user.id, revokedAt: IsNull() }, { revokedAt: now });
    await manager.getRepository(UserInvitation).update(
      {
        userId: user.id,
        organizationId,
        acceptedAt: IsNull(),
        revokedAt: IsNull(),
      },
      { revokedAt: now },
    );
    await manager.getRepository(PasswordResetToken).update(
      {
        userId: user.id,
        organizationId,
        consumedAt: IsNull(),
        revokedAt: IsNull(),
      },
      { revokedAt: now },
    );
  }

  private async assertNotLastOrgAdmin(
    manager: EntityManager,
    organizationId: string,
    userId: string,
  ) {
    const targetIsAdmin = await manager
      .getRepository(User)
      .createQueryBuilder('user')
      .innerJoin('user.roles', 'role')
      .where('user.id = :userId', { userId })
      .andWhere('user.organizationId = :organizationId', { organizationId })
      .andWhere('role.name = :roleName', { roleName: 'OrgAdmin' })
      .getExists();
    if (!targetIsAdmin) return;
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
        'The last active organization administrator cannot be removed',
      );
    }
  }

  private async invitationStates(users: User[]) {
    if (!users.length) {
      return new Map<string, ReturnType<UsersService['presentInvitation']>>();
    }
    const invitations = await this.invitations.find({
      where: { userId: In(users.map((user) => user.id)) },
      order: { createdAt: 'DESC' },
    });
    const latest = new Map<string, UserInvitation>();
    for (const invitation of invitations) {
      if (!latest.has(invitation.userId))
        latest.set(invitation.userId, invitation);
    }
    const deliveryIds = [...latest.values()]
      .map((invitation) => invitation.latestEmailDeliveryId)
      .filter((id): id is string => Boolean(id));
    const deliveries = deliveryIds.length
      ? await this.deliveries.findBy({ id: In(deliveryIds) })
      : [];
    const byId = new Map(deliveries.map((delivery) => [delivery.id, delivery]));
    return new Map(
      [...latest.entries()].map(([userId, invitation]) => [
        userId,
        this.presentInvitation(
          invitation,
          invitation.latestEmailDeliveryId
            ? byId.get(invitation.latestEmailDeliveryId)
            : undefined,
        ),
      ]),
    );
  }

  private presentInvitation(
    invitation: UserInvitation,
    delivery?: EmailDelivery,
  ) {
    const state = invitation.acceptedAt
      ? 'accepted'
      : invitation.revokedAt
        ? 'revoked'
        : invitation.expiresAt.getTime() <= Date.now()
          ? 'expired'
          : delivery?.status === EmailDeliveryStatus.Failed
            ? 'delivery_failed'
            : 'pending';
    return {
      id: invitation.id,
      state,
      expiresAt: invitation.expiresAt,
      lastSentAt: invitation.lastSentAt,
      sendCount: invitation.sendCount,
      deliveryStatus: delivery?.status ?? null,
    };
  }

  private presentUser(user: User) {
    return {
      id: user.id,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      deletedAt: user.deletedAt,
      organizationId: user.organizationId,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      status: user.status,
      lastLoginAt: user.lastLoginAt,
      activatedAt: user.activatedAt,
      roles: user.roles,
    };
  }

  private recordInvitationDelivery(
    actor: AuthenticatedUser,
    user: User,
    invitation: UserInvitation,
    delivery: EmailDelivery,
  ) {
    return this.audit.record({
      organizationId: user.organizationId,
      actorUserId: actor.id,
      action:
        delivery.status === EmailDeliveryStatus.Sent
          ? 'user.invitation_sent'
          : 'user.invitation_send_failed',
      targetType: 'user',
      targetId: user.id,
      context: {
        invitationId: invitation.id,
        deliveryStatus: delivery.status,
        providerMessageId: delivery.providerMessageId,
      },
    });
  }

  private invitationIdempotencyKey(invitation: UserInvitation) {
    return `user-invitation:${invitation.id}:${invitation.sendCount}`;
  }

  private expiresAt(key: string, fallback: number) {
    return new Date(
      Date.now() + this.config.get<number>(key, fallback) * 1_000,
    );
  }

  private parseFilters(raw: string | undefined, allowed: string[]) {
    if (!raw) return {} as Record<string, string>;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return Object.fromEntries(
        Object.entries(parsed).filter(
          ([key, value]) => allowed.includes(key) && typeof value === 'string',
        ),
      ) as Record<string, string>;
    } catch {
      return {};
    }
  }
}
