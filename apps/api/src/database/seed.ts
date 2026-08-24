import * as argon2 from 'argon2';
import { EntityManager } from 'typeorm';
import dataSource from './data-source';
import {
  AuditLog,
  Call,
  CallMode,
  CallParticipant,
  CallStatus,
  Contact,
  ContactGroup,
  Conversation,
  ConversationParticipant,
  ConversationType,
  Device,
  DeviceCredential,
  DeviceStatus,
  DeviceType,
  Organization,
  OrganizationStatus,
  ParticipantRole,
  ParticipantType,
  Permission,
  PlatformPermission,
  PlatformRole,
  RecordingMode,
  Role,
  Message,
  User,
  UserStatus,
} from './entities';
import {
  describePermission,
  PERMISSION_CATALOG,
  STARTER_ROLE_PERMISSIONS,
} from '../rbac/permission-catalog';
import {
  describePlatformPermission,
  PLATFORM_PERMISSION_CATALOG,
  PLATFORM_STARTER_ROLE_PERMISSIONS,
} from '../platform/platform-permission-catalog';

async function ensureDemoMessaging(
  manager: EntityManager,
  organizationId: string,
  admin: User,
  operator: User,
  viewer: User,
) {
  const conversations = manager.getRepository(Conversation);
  const participants = manager.getRepository(ConversationParticipant);
  const messages = manager.getRepository(Message);
  const directKey = [admin.id, operator.id].sort().join(':');

  let direct = await conversations.findOne({
    where: { organizationId, directKey },
  });
  direct ??= await conversations.save({
    organizationId,
    type: ConversationType.Direct,
    title: null,
    directKey,
    createdByUserId: admin.id,
    lastMessageAt: null,
  });

  let responseTeam = await conversations.findOne({
    where: {
      organizationId,
      type: ConversationType.Group,
      title: 'Central response channel',
    },
  });
  responseTeam ??= await conversations.save({
    organizationId,
    type: ConversationType.Group,
    title: 'Central response channel',
    directKey: null,
    createdByUserId: admin.id,
    lastMessageAt: null,
  });

  for (const [conversation, members] of [
    [direct, [admin, operator]],
    [responseTeam, [admin, operator, viewer]],
  ] as const) {
    for (const member of members) {
      const existing = await participants.findOne({
        where: { conversationId: conversation.id, userId: member.id },
      });
      if (!existing) {
        await participants.save({
          organizationId,
          conversationId: conversation.id,
          userId: member.id,
          lastReadMessageId: null,
          lastReadAt: null,
        });
      }
    }
  }

  const samples = [
    {
      conversation: direct,
      sender: admin,
      clientMessageId: '10000000-0000-4000-8000-000000000001',
      body: 'Morning Jordan — the operations board is ready for review.',
    },
    {
      conversation: direct,
      sender: operator,
      clientMessageId: '10000000-0000-4000-8000-000000000002',
      body: 'Confirmed. I will monitor the Central response queue.',
    },
    {
      conversation: responseTeam,
      sender: operator,
      clientMessageId: '10000000-0000-4000-8000-000000000003',
      body: 'Central team: Navigator 500 is offline and needs a connectivity check.',
    },
  ];
  for (const sample of samples) {
    const existing = await messages.findOneBy({
      organizationId,
      senderUserId: sample.sender.id,
      clientMessageId: sample.clientMessageId,
    });
    if (!existing) {
      const saved = await messages.save({
        organizationId,
        conversationId: sample.conversation.id,
        senderUserId: sample.sender.id,
        clientMessageId: sample.clientMessageId,
        body: sample.body,
      });
      sample.conversation.lastMessageAt = saved.createdAt;
      await conversations.save(sample.conversation);
    }
  }
}

async function seed() {
  await dataSource.initialize();
  await dataSource.transaction(async (manager) => {
    const platformPermissions = manager.getRepository(PlatformPermission);
    await platformPermissions.upsert(
      PLATFORM_PERMISSION_CATALOG.map(describePlatformPermission),
      ['key'],
    );
    const platformPermissionList = await platformPermissions.find();
    const platformByKey = new Map(
      platformPermissionList.map((permission) => [permission.key, permission]),
    );
    const platformRoles = manager.getRepository(PlatformRole);
    for (const [name, keys] of Object.entries(
      PLATFORM_STARTER_ROLE_PERMISSIONS,
    )) {
      let role = await platformRoles.findOne({
        where: { name, isSystem: true },
        relations: { permissions: true },
      });
      role ??= platformRoles.create({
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
      role.permissions = keys.map((key) => platformByKey.get(key)!);
      await platformRoles.save(role);
    }
    const organizations = manager.getRepository(Organization);
    const existing = await organizations.findOne({
      where: { slug: 'northstar' },
    });
    if (existing) {
      // Keep the development seed useful after an ordered schema upgrade. This
      // only refreshes the three system starter roles; custom roles stay intact.
      const permissionsRepo = manager.getRepository(Permission);
      await permissionsRepo.upsert(PERMISSION_CATALOG.map(describePermission), [
        'key',
      ]);
      const permissionList = await permissionsRepo.find();
      const byKey = new Map(
        permissionList.map((permission) => [permission.key, permission]),
      );
      const rolesRepo = manager.getRepository(Role);
      for (const [name, keys] of Object.entries(STARTER_ROLE_PERMISSIONS)) {
        const role = await rolesRepo.findOne({
          where: {
            organizationId: existing.id,
            name,
            isSystem: true,
          },
          relations: { permissions: true },
        });
        if (role) {
          role.permissions = keys.map((key) => byKey.get(key)!);
          await rolesRepo.save(role);
        }
      }

      const navigator = await manager.getRepository(Device).findOne({
        where: {
          organizationId: existing.id,
          identifier: 'RW-NAV5-CEN-001',
        },
      });
      if (navigator) {
        const credentials = manager.getRepository(DeviceCredential);
        const credential = await credentials.findOneBy({
          deviceId: navigator.id,
        });
        if (!credential) {
          await credentials.save({
            organizationId: existing.id,
            deviceId: navigator.id,
            credentialHash: await argon2.hash(
              process.env.DEMO_DEVICE_CREDENTIAL ??
                'demo-headset-credential-change-me',
            ),
            capabilities: ['call', 'zoom', 'torch', 'capture'],
            issuedAt: new Date(),
            rotatedAt: null,
            lastUsedAt: null,
          });
        }
      }
      const existingUsers = await manager.getRepository(User).find({
        where: { organizationId: existing.id },
      });
      const admin = existingUsers.find((user) =>
        user.email.startsWith('admin@'),
      );
      const operator = existingUsers.find(
        (user) => user.email === 'operator@northstar.example',
      );
      const viewer = existingUsers.find(
        (user) => user.email === 'viewer@northstar.example',
      );
      if (admin && operator && viewer) {
        await ensureDemoMessaging(
          manager,
          existing.id,
          admin,
          operator,
          viewer,
        );
      }
      process.stdout.write('Refreshed existing Northstar demo seed.\n');
      return;
    }

    const permissionsRepo = manager.getRepository(Permission);
    await permissionsRepo.upsert(PERMISSION_CATALOG.map(describePermission), [
      'key',
    ]);
    const permissionList = await permissionsRepo.find();
    const byKey = new Map(
      permissionList.map((permission) => [permission.key, permission]),
    );
    const organization = await organizations.save({
      name: 'Northstar Field Services',
      slug: 'northstar',
      status: OrganizationStatus.Active,
      settings: {
        defaultRecordingMode: RecordingMode.Off,
        retentionDays: 30,
        timezone: 'America/Chicago',
      },
    });
    const rolesRepo = manager.getRepository(Role);
    const roles = new Map<string, Role>();
    for (const [name, keys] of Object.entries(STARTER_ROLE_PERMISSIONS)) {
      const role = await rolesRepo.save({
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
      });
      roles.set(name, role);
    }

    const password = process.env.DEMO_ADMIN_PASSWORD ?? 'ChangeMe123!';
    const passwordHash = await argon2.hash(password);
    const users = manager.getRepository(User);
    const admin = await users.save({
      organizationId: organization.id,
      email: process.env.DEMO_ADMIN_EMAIL ?? 'admin@northstar.example',
      passwordHash,
      firstName: 'Avery',
      lastName: 'Morgan',
      status: UserStatus.Active,
      lastLoginAt: null,
      activatedAt: new Date(),
      credentialVersion: 0,
      roles: [roles.get('OrgAdmin')!],
    });
    const operator = await users.save({
      organizationId: organization.id,
      email: 'operator@northstar.example',
      passwordHash,
      firstName: 'Jordan',
      lastName: 'Lee',
      status: UserStatus.Active,
      lastLoginAt: null,
      activatedAt: new Date(),
      credentialVersion: 0,
      roles: [roles.get('Operator')!],
    });
    const viewer = await users.save({
      organizationId: organization.id,
      email: 'viewer@northstar.example',
      passwordHash,
      firstName: 'Sam',
      lastName: 'Patel',
      status: UserStatus.Active,
      lastLoginAt: null,
      activatedAt: new Date(),
      credentialVersion: 0,
      roles: [roles.get('Viewer')!],
    });
    await users.save({
      organizationId: organization.id,
      email: 'riley@northstar.example',
      passwordHash,
      firstName: 'Riley',
      lastName: 'Chen',
      status: UserStatus.Invited,
      lastLoginAt: null,
      activatedAt: null,
      credentialVersion: 0,
      roles: [],
    });

    const contactsRepo = manager.getRepository(Contact);
    const mae = await contactsRepo.save({
      organizationId: organization.id,
      displayName: 'Mae Okafor',
      email: 'mae.okafor@northstar.example',
      phone: '+1 312 555 0142',
      externalRef: 'FIELD-1048',
      metadata: { region: 'Central', specialty: 'Electrical systems' },
    });
    const devon = await contactsRepo.save({
      organizationId: organization.id,
      displayName: 'Devon Reyes',
      email: 'devon.reyes@northstar.example',
      phone: '+1 414 555 0188',
      externalRef: 'FIELD-1091',
      metadata: { region: 'Great Lakes', specialty: 'Mechanical systems' },
    });
    const priya = await contactsRepo.save({
      organizationId: organization.id,
      displayName: 'Priya Shah',
      email: 'priya.shah@northstar.example',
      phone: '+1 773 555 0117',
      externalRef: 'EXPERT-203',
      metadata: { region: 'Remote', specialty: 'Safety review' },
    });
    await manager.getRepository(ContactGroup).save({
      organizationId: organization.id,
      name: 'Central response team',
      description: 'Primary field contacts for central-region incidents',
      members: [mae, priya],
    });
    await manager.getRepository(ContactGroup).save({
      organizationId: organization.id,
      name: 'Mechanical specialists',
      description: 'Escalation contacts for mechanical diagnostics',
      members: [devon],
    });

    const devices = manager.getRepository(Device);
    const navigator = await devices.save({
      organizationId: organization.id,
      contactId: mae.id,
      label: 'Navigator 500 · Central 01',
      type: DeviceType.RealWear,
      identifier: 'RW-NAV5-CEN-001',
      status: DeviceStatus.Offline,
      lastSeenAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      appVersion: '0.8.4',
    });
    await manager.getRepository(DeviceCredential).save({
      organizationId: organization.id,
      deviceId: navigator.id,
      credentialHash: await argon2.hash(
        process.env.DEMO_DEVICE_CREDENTIAL ??
          'demo-headset-credential-change-me',
      ),
      capabilities: ['call', 'zoom', 'torch', 'capture'],
      issuedAt: new Date(),
      rotatedAt: null,
      lastUsedAt: null,
    });
    await devices.save({
      organizationId: organization.id,
      contactId: devon.id,
      label: 'HMT-1 · Great Lakes 03',
      type: DeviceType.RealWear,
      identifier: 'RW-HMT1-GL-003',
      status: DeviceStatus.Unprovisioned,
      lastSeenAt: null,
      appVersion: null,
    });
    await devices.save({
      organizationId: organization.id,
      contactId: priya.id,
      label: 'Expert browser station',
      type: DeviceType.Web,
      identifier: 'WEB-EXPERT-203',
      status: DeviceStatus.Online,
      lastSeenAt: new Date(Date.now() - 4 * 60 * 1000),
      appVersion: '1.0.0',
    });

    const endedAt = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const startedAt = new Date(endedAt.getTime() - 22 * 60 * 1000);
    const call = await manager.getRepository(Call).save({
      organizationId: organization.id,
      initiatedByUserId: operator.id,
      initiatedByDeviceId: null,
      context: {},
      mode: CallMode.Video,
      recordingMode: RecordingMode.Off,
      status: CallStatus.Ended,
      roomName: 'phase-1-history-sample',
      startedAt,
      endedAt,
      endReason: 'host_ended',
      consentAcknowledged: false,
    });
    await manager.getRepository(CallParticipant).save([
      {
        organizationId: organization.id,
        callId: call.id,
        participantType: ParticipantType.User,
        userId: operator.id,
        deviceId: null,
        contactId: null,
        joinedAt: startedAt,
        leftAt: endedAt,
        role: ParticipantRole.Host,
      },
      {
        organizationId: organization.id,
        callId: call.id,
        participantType: ParticipantType.Device,
        userId: null,
        deviceId: navigator.id,
        contactId: mae.id,
        joinedAt: new Date(startedAt.getTime() + 40_000),
        leftAt: new Date(endedAt.getTime() - 15_000),
        role: ParticipantRole.Participant,
      },
    ]);
    await manager.getRepository(AuditLog).save([
      {
        organizationId: organization.id,
        actorUserId: admin.id,
        action: 'organization.seeded',
        targetType: 'organization',
        targetId: organization.id,
        ip: '127.0.0.1',
        userAgent: 'seed-script',
        context: { source: 'development-seed' },
      },
      {
        organizationId: organization.id,
        actorUserId: operator.id,
        action: 'device.read',
        targetType: 'device',
        targetId: navigator.id,
        ip: '127.0.0.1',
        userAgent: 'seed-script',
        context: { source: 'development-seed' },
      },
    ]);
    await ensureDemoMessaging(
      manager,
      organization.id,
      admin,
      operator,
      viewer,
    );
    process.stdout.write(
      'Seeded Northstar Field Services. Login: northstar / ' +
        (process.env.DEMO_ADMIN_EMAIL ?? 'admin@northstar.example') +
        '\n',
    );
  });
  await dataSource.destroy();
}

seed().catch(async (error: unknown) => {
  process.stderr.write(String(error) + '\n');
  if (dataSource.isInitialized) await dataSource.destroy();
  process.exitCode = 1;
});
