import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { DataSource, Repository } from 'typeorm';
import {
  Contact,
  Device,
  Organization,
  OrganizationStatus,
  Permission,
  RecordingMode,
  Role,
  User,
  UserStatus,
} from '../database/entities';
import {
  describePermission,
  PERMISSION_CATALOG,
  STARTER_ROLE_PERMISSIONS,
} from '../rbac/permission-catalog';
import { OnboardOrganizationDto } from './dto/onboard-organization.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { ConsultationTargetService } from '../calls/consultation-target.service';

@Injectable()
export class OrganizationsService {
  constructor(
    @InjectRepository(Organization)
    private readonly organizations: Repository<Organization>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Role) private readonly roles: Repository<Role>,
    @InjectRepository(Contact) private readonly contacts: Repository<Contact>,
    @InjectRepository(Device) private readonly devices: Repository<Device>,
    private readonly dataSource: DataSource,
    private readonly consultationTargets: ConsultationTargetService,
  ) {}

  async onboard(input: OnboardOrganizationDto) {
    const slug = input.slug.toLowerCase();
    if (await this.organizations.exists({ where: { slug } })) {
      throw new ConflictException('Workspace slug is already in use');
    }

    return this.dataSource.transaction(async (manager) => {
      const permissionsRepo = manager.getRepository(Permission);
      await permissionsRepo.upsert(PERMISSION_CATALOG.map(describePermission), [
        'key',
      ]);
      const permissions = await permissionsRepo.find();
      const byKey = new Map(
        permissions.map((permission) => [permission.key, permission]),
      );
      const organization = await manager.getRepository(Organization).save({
        name: input.name.trim(),
        slug,
        status: OrganizationStatus.Active,
        settings: {
          defaultRecordingMode: RecordingMode.Off,
          retentionDays: 30,
          timezone: 'UTC',
        },
      });
      const rolesRepo = manager.getRepository(Role);
      const roles: Role[] = [];
      for (const [name, keys] of Object.entries(STARTER_ROLE_PERMISSIONS)) {
        roles.push(
          await rolesRepo.save(
            rolesRepo.create({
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
          ),
        );
      }
      const adminRole = roles.find((role) => role.name === 'OrgAdmin')!;
      await manager.getRepository(User).save({
        organizationId: organization.id,
        email: input.adminEmail.toLowerCase(),
        passwordHash: await argon2.hash(input.adminPassword),
        firstName: input.adminFirstName.trim(),
        lastName: input.adminLastName.trim(),
        status: UserStatus.Active,
        lastLoginAt: null,
        activatedAt: new Date(),
        credentialVersion: 0,
        roles: [adminRole],
      });
      return {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        status: organization.status,
      };
    });
  }

  async current(organizationId: string) {
    const organization = await this.organizations.findOne({
      where: { id: organizationId },
    });
    if (!organization) {
      throw new NotFoundException('Organization not found');
    }
    return organization;
  }

  async update(organizationId: string, input: UpdateOrganizationDto) {
    const organization = await this.current(organizationId);
    if (input.name) {
      organization.name = input.name.trim();
    }
    if (input.settings) {
      organization.settings = { ...organization.settings, ...input.settings };
    }
    return this.organizations.save(organization);
  }

  async readiness(organizationId: string) {
    const [
      organization,
      activeUsers,
      contacts,
      devices,
      roleAssignments,
      callableTargets,
    ] = await Promise.all([
      this.current(organizationId),
      this.users.count({
        where: { organizationId, status: UserStatus.Active },
      }),
      this.contacts.count({ where: { organizationId } }),
      this.devices.count({ where: { organizationId } }),
      this.users
        .createQueryBuilder('user')
        .innerJoin('user.roles', 'role')
        .where('user.organizationId = :organizationId', { organizationId })
        .andWhere('user.status = :status', { status: UserStatus.Active })
        .getCount(),
      this.consultationTargets.countCallableTargets(organizationId),
    ]);

    const stages = [
      {
        key: 'organization',
        label: 'Organization',
        complete: Boolean(organization.name && organization.settings.timezone),
        evidence: organization.name + ' · ' + organization.settings.timezone,
        href: '/settings',
        action: 'Review settings',
      },
      {
        key: 'people',
        label: 'People',
        complete: activeUsers > 0,
        evidence:
          activeUsers + ' active ' + (activeUsers === 1 ? 'user' : 'users'),
        href: '/users',
        action: activeUsers > 0 ? 'Manage people' : 'Add a user',
      },
      {
        key: 'permissions',
        label: 'Permissions',
        complete: activeUsers > 0 && roleAssignments >= activeUsers,
        evidence:
          roleAssignments +
          ' of ' +
          activeUsers +
          ' active users have an assigned role',
        href: '/roles',
        action: 'Assign roles',
      },
      {
        key: 'contacts',
        label: 'Contacts',
        complete: contacts > 0,
        evidence:
          contacts +
          ' consultation ' +
          (contacts === 1 ? 'contact' : 'contacts'),
        href: '/contacts',
        action: contacts > 0 ? 'Manage contacts' : 'Add a contact',
      },
      {
        key: 'devices',
        label: 'Callable targets',
        complete: callableTargets > 0,
        evidence:
          callableTargets +
          ' callable ' +
          (callableTargets === 1 ? 'target' : 'targets') +
          ` · ${devices} registered ${devices === 1 ? 'device' : 'devices'}`,
        href: '/devices',
        action:
          callableTargets > 0 ? 'Manage endpoints' : 'Provision an endpoint',
      },
    ];
    const ready = stages.every((stage) => stage.complete);
    return {
      ready,
      stages: [
        ...stages,
        {
          key: 'ready',
          label: 'Ready',
          complete: ready,
          evidence: ready
            ? 'Control plane setup is complete'
            : 'Complete the preceding setup stages',
          href: ready
            ? '/calls'
            : stages.find((stage) => !stage.complete)!.href,
          action: ready ? 'View call history' : 'Continue setup',
        },
      ],
      nextAction: stages.find((stage) => !stage.complete) ?? null,
    };
  }
}
