import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { Brackets, DataSource, IsNull, Repository } from 'typeorm';
import { PageQueryDto, pageResponse } from '../common/dto/page-query.dto';
import {
  Device,
  DeviceCredential,
  DeviceSession,
  DeviceStatus,
  Organization,
  OrganizationPurgeStatus,
  OrganizationStatus,
  Permission,
  RecordingMode,
  RefreshSession,
  Role,
  User,
  UserInvitation,
  UserStatus,
} from '../database/entities';
import { DeviceGatewayService } from '../device-gateway/device-gateway.service';
import { EmailService } from '../email/email.service';
import {
  describePermission,
  PERMISSION_CATALOG,
  STARTER_ROLE_PERMISSIONS,
} from '../rbac/permission-catalog';
import type {
  CreatePlatformTenantDto,
  DeletePlatformTenantDto,
  UpdatePlatformTenantDto,
} from './dto/platform-tenant.dto';
import { PlatformAuditService } from './platform-audit.service';
import type { AuthenticatedPlatformUser } from './platform-auth.types';
import { AuthTokenService } from '../auth/auth-token.service';
import { MessagingGatewayService } from '../messaging/messaging-gateway.service';

@Injectable()
export class PlatformTenantsService {
  constructor(
    @InjectRepository(Organization)
    private readonly organizations: Repository<Organization>,
    private readonly dataSource: DataSource,
    private readonly tokens: AuthTokenService,
    private readonly email: EmailService,
    private readonly audit: PlatformAuditService,
    private readonly gateway: DeviceGatewayService,
    private readonly messagingGateway: MessagingGatewayService,
    private readonly config: ConfigService,
  ) {}

  async list(query: PageQueryDto) {
    const builder = this.organizations
      .createQueryBuilder('organization')
      .withDeleted();
    if (query.search) {
      builder.andWhere(
        new Brackets((search) =>
          search
            .where('organization.name ILIKE :search', {
              search: `%${query.search}%`,
            })
            .orWhere('organization.slug ILIKE :search', {
              search: `%${query.search}%`,
            }),
        ),
      );
    }
    const allowedSort = new Set(['name', 'slug', 'status', 'createdAt']);
    const [requested, direction] = (query.sort ?? 'createdAt:desc').split(':');
    const sort = allowedSort.has(requested) ? requested : 'createdAt';
    const [organizations, total] = await builder
      .orderBy(`organization.${sort}`, direction === 'asc' ? 'ASC' : 'DESC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return pageResponse(
      await Promise.all(
        organizations.map((organization) => this.present(organization)),
      ),
      total,
      query,
    );
  }

  async get(id: string) {
    const organization = await this.organizations.findOne({
      where: { id },
      withDeleted: true,
    });
    if (!organization) throw new NotFoundException('Organization not found');
    return this.present(organization);
  }

  async create(
    input: CreatePlatformTenantDto,
    actor: AuthenticatedPlatformUser,
  ) {
    const slug = input.slug.trim().toLowerCase();
    const adminEmail = input.adminEmail.trim().toLowerCase();
    const existing = await this.organizations.findOne({
      where: { slug },
      withDeleted: true,
    });
    if (existing) {
      const admin = await this.dataSource.getRepository(User).findOne({
        where: { organizationId: existing.id, email: adminEmail },
        withDeleted: true,
      });
      if (admin) {
        return { ...(await this.present(existing)), alreadyProvisioned: true };
      }
      throw new ConflictException('Workspace slug is already in use');
    }

    const issued = this.tokens.issue();
    const expiresAt = new Date(
      Date.now() +
        this.config.get<number>('USER_INVITATION_TTL_SECONDS', 259_200) * 1000,
    );
    const result = await this.dataSource.transaction(async (manager) => {
      const permissionsRepo = manager.getRepository(Permission);
      await permissionsRepo.upsert(PERMISSION_CATALOG.map(describePermission), [
        'key',
      ]);
      const permissions = await permissionsRepo.find();
      const byKey = new Map(permissions.map((item) => [item.key, item]));
      const organization = await manager.getRepository(Organization).save({
        name: input.name.trim(),
        slug,
        status: OrganizationStatus.Active,
        purgeStatus: OrganizationPurgeStatus.None,
        purgeScheduledAt: null,
        purgeNextAttemptAt: null,
        purgeLastAttemptAt: null,
        purgeAttempts: 0,
        purgeFailureCode: null,
        settings: {
          defaultRecordingMode:
            input.settings?.defaultRecordingMode ?? RecordingMode.Off,
          retentionDays: input.settings?.retentionDays ?? 30,
          timezone: input.settings?.timezone?.trim() || 'UTC',
        },
      });
      const roles: Role[] = [];
      for (const [name, keys] of Object.entries(STARTER_ROLE_PERMISSIONS)) {
        roles.push(
          await manager.getRepository(Role).save({
            organizationId: organization.id,
            name,
            description:
              name === 'OrgAdmin'
                ? 'Full organization administration'
                : name === 'Operator'
                  ? 'Manage consultation contacts and devices'
                  : 'Read-only operational access',
            isSystem: true,
            permissions: keys.map((key) => byKey.get(key)!),
          }),
        );
      }
      const admin = await manager.getRepository(User).save({
        organizationId: organization.id,
        email: adminEmail,
        passwordHash: await argon2.hash(randomBytes(32).toString('base64url')),
        firstName: input.adminFirstName.trim(),
        lastName: input.adminLastName.trim(),
        status: UserStatus.Invited,
        lastLoginAt: null,
        activatedAt: null,
        credentialVersion: 0,
        roles: [roles.find((role) => role.name === 'OrgAdmin')!],
      });
      const invitationRepository = manager.getRepository(UserInvitation);
      const invitation = await invitationRepository.save(
        invitationRepository.create({
          organizationId: organization.id,
          userId: admin.id,
          createdByUserId: null,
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
      return { organization, admin, invitation };
    });

    const delivery = await this.email.sendInvitation({
      organizationId: result.organization.id,
      userId: result.admin.id,
      recipient: result.admin.email,
      firstName: result.admin.firstName,
      inviterName: `${actor.firstName} ${actor.lastName}`,
      organizationName: result.organization.name,
      workspaceSlug: result.organization.slug,
      roleNames: ['OrgAdmin'],
      token: issued.token,
      expiresAt,
      idempotencyKey: `tenant-provision:${result.invitation.id}`,
    });
    result.invitation.latestEmailDeliveryId = delivery.id;
    await this.dataSource.getRepository(UserInvitation).save(result.invitation);
    await this.audit.record({
      platformUserId: actor.id,
      organizationId: result.organization.id,
      action: 'platform.tenant.created',
      targetType: 'organization',
      targetId: result.organization.id,
      context: {
        slug,
        initialAdminInvitationId: result.invitation.id,
        deliveryStatus: delivery.status,
      },
    });
    return {
      ...(await this.present(result.organization)),
      alreadyProvisioned: false,
    };
  }

  async update(
    id: string,
    input: UpdatePlatformTenantDto,
    actor: AuthenticatedPlatformUser,
  ) {
    const organization = await this.organizations.findOneBy({ id });
    if (!organization) throw new NotFoundException('Organization not found');
    if (input.name) organization.name = input.name.trim();
    if (input.settings) {
      organization.settings = { ...organization.settings, ...input.settings };
    }
    await this.organizations.save(organization);
    await this.audit.record({
      platformUserId: actor.id,
      organizationId: organization.id,
      action: 'platform.tenant.updated',
      targetType: 'organization',
      targetId: organization.id,
    });
    return this.present(organization);
  }

  async suspend(id: string, actor: AuthenticatedPlatformUser) {
    const deviceIds = await this.dataSource.transaction(async (manager) => {
      const organization = await manager.getRepository(Organization).findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!organization) throw new NotFoundException('Organization not found');
      if (organization.status === OrganizationStatus.Suspended) return [];
      organization.status = OrganizationStatus.Suspended;
      await manager.getRepository(Organization).save(organization);
      await manager
        .getRepository(User)
        .createQueryBuilder()
        .update()
        .set({ credentialVersion: () => '"credentialVersion" + 1' })
        .where('"organizationId" = :id', { id })
        .execute();
      await manager
        .getRepository(RefreshSession)
        .createQueryBuilder()
        .update()
        .set({ revokedAt: new Date() })
        .where('"revokedAt" IS NULL')
        .andWhere(
          '"userId" IN (SELECT "id" FROM "users" WHERE "organizationId" = :organizationId)',
          { organizationId: id },
        )
        .execute();
      const devices = await manager.getRepository(Device).find({
        where: { organizationId: id },
      });
      await manager
        .getRepository(DeviceCredential)
        .delete({ organizationId: id });
      await manager
        .getRepository(DeviceSession)
        .update(
          { organizationId: id, disconnectedAt: IsNull() },
          { disconnectedAt: new Date() },
        );
      await manager
        .getRepository(Device)
        .update({ organizationId: id }, { status: DeviceStatus.Unprovisioned });
      return devices.map((device) => device.id);
    });
    deviceIds.forEach((deviceId) =>
      this.gateway.disconnectDevice(deviceId, 'organization_suspended'),
    );
    this.messagingGateway.disconnectOrganization(id, 'organization_suspended');
    await this.audit.record({
      platformUserId: actor.id,
      organizationId: id,
      action: 'platform.tenant.suspended',
      targetType: 'organization',
      targetId: id,
    });
    return this.get(id);
  }

  async reactivate(id: string, actor: AuthenticatedPlatformUser) {
    const organization = await this.organizations.findOne({
      where: { id },
      withDeleted: true,
    });
    if (!organization) throw new NotFoundException('Organization not found');
    organization.status = OrganizationStatus.Active;
    organization.deletedAt = null;
    organization.purgeStatus = OrganizationPurgeStatus.None;
    organization.purgeScheduledAt = null;
    organization.purgeNextAttemptAt = null;
    organization.purgeFailureCode = null;
    await this.organizations.save(organization);
    await this.audit.record({
      platformUserId: actor.id,
      organizationId: id,
      action: 'platform.tenant.reactivated',
      targetType: 'organization',
      targetId: id,
    });
    return this.get(id);
  }

  async scheduleDeletion(
    id: string,
    input: DeletePlatformTenantDto,
    actor: AuthenticatedPlatformUser,
  ) {
    const organization = await this.organizations.findOneBy({ id });
    if (!organization) throw new NotFoundException('Organization not found');
    if (
      input.slug !== organization.slug ||
      input.acknowledgement !== 'DELETE'
    ) {
      throw new ConflictException('Deletion confirmation does not match');
    }
    await this.suspend(id, actor);
    const now = new Date();
    organization.status = OrganizationStatus.Suspended;
    organization.deletedAt = now;
    organization.purgeStatus = OrganizationPurgeStatus.Scheduled;
    organization.purgeScheduledAt = new Date(
      now.getTime() +
        this.config.get<number>('ORGANIZATION_PURGE_GRACE_DAYS', 30) *
          86_400_000,
    );
    organization.purgeNextAttemptAt = organization.purgeScheduledAt;
    organization.purgeFailureCode = null;
    await this.organizations.save(organization);
    await this.audit.record({
      platformUserId: actor.id,
      organizationId: id,
      action: 'platform.tenant.deletion_scheduled',
      targetType: 'organization',
      targetId: id,
      context: {
        purgeScheduledAt: organization.purgeScheduledAt.toISOString(),
      },
    });
    return this.get(id);
  }

  private async present(organization: Organization) {
    const users = await this.dataSource.getRepository(User).count({
      where: { organizationId: organization.id },
      withDeleted: true,
    });
    const invitedAdmins = await this.dataSource.getRepository(User).count({
      where: { organizationId: organization.id, status: UserStatus.Invited },
    });
    return {
      ...organization,
      userCount: users,
      invitedUserCount: invitedAdmins,
    };
  }
}
