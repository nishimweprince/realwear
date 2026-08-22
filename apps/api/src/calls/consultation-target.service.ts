import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, EntityManager, ILike, In, Repository } from 'typeorm';
import {
  Contact,
  ContactGroup,
  Device,
  DeviceCredential,
  DeviceStatus,
  User,
  UserStatus,
} from '../database/entities';
import type {
  ConsultationRoute,
  ConsultationTarget,
  ConsultationTargetSelection,
  ResolvedConsultationInvitee,
  ResolvedConsultationTargets,
  TargetPrincipal,
} from './consultation-target.types';

interface TargetInput {
  targets?: ConsultationTargetSelection[];
  invitedUserIds?: string[];
  invitedDeviceIds?: string[];
  invitedContactIds?: string[];
  invitedGroupIds?: string[];
}

type ContactGraph = Contact & {
  linkedUser: User | null;
  devices: Device[];
};

@Injectable()
export class ConsultationTargetService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Contact) private readonly contacts: Repository<Contact>,
    @InjectRepository(ContactGroup)
    private readonly groups: Repository<ContactGroup>,
    @InjectRepository(Device) private readonly devices: Repository<Device>,
    @InjectRepository(DeviceCredential)
    private readonly credentials: Repository<DeviceCredential>,
  ) {}

  async discover(
    organizationId: string,
    search?: string,
    includeDevices = false,
    initiator?: TargetPrincipal,
  ): Promise<ConsultationTarget[]> {
    const [users, contacts, groups] = await Promise.all([
      this.findUsers(organizationId, search),
      this.findContacts(organizationId, search),
      this.findGroups(organizationId, search),
    ]);
    const deviceIds = [
      ...new Set([
        ...contacts.flatMap((contact) =>
          contact.devices.map((device) => device.id),
        ),
        ...groups.flatMap((group) =>
          group.members.flatMap((member) =>
            member.devices.map((device) => device.id),
          ),
        ),
      ]),
    ];
    const credentialMap = await this.credentialMap(organizationId, deviceIds);
    const contactsByLinkedUser = new Map(
      contacts
        .filter((contact) => contact.linkedUserId)
        .map((contact) => [contact.linkedUserId!, contact]),
    );
    const results: ConsultationTarget[] = [];

    for (const contact of contacts) {
      results.push(this.contactTarget(contact, credentialMap, initiator));
    }
    for (const user of users) {
      if (contactsByLinkedUser.has(user.id)) continue;
      const route = this.userRoute(user);
      const isSelf = initiator?.type === 'user' && initiator.id === user.id;
      results.push({
        key: `user:${user.id}`,
        sourceType: 'user',
        sourceId: user.id,
        targetType: 'person',
        displayName: `${user.firstName} ${user.lastName}`,
        detail:
          user.status === UserStatus.Active
            ? 'Team member · available in portal'
            : `Team member · ${user.status}`,
        availability: route && !isSelf ? 'available' : 'unavailable',
        selectable: Boolean(route) && !isSelf,
        unavailableReason: isSelf
          ? 'This is the current host'
          : this.userUnavailableReason(user),
        routes: route && !isSelf ? [route] : [],
      });
    }
    for (const group of groups) {
      const memberTargets = group.members.map((member) =>
        this.contactTarget(member as ContactGraph, credentialMap, initiator),
      );
      const reachable = memberTargets.filter((target) => target.selectable);
      const excludedInitiator = memberTargets.some(
        (target) => target.unavailableReason === 'No other callable endpoint',
      );
      results.push({
        key: `group:${group.id}`,
        sourceType: 'group',
        sourceId: group.id,
        targetType: 'group',
        displayName: group.name,
        detail: `${reachable.length} of ${memberTargets.length} members reachable`,
        availability:
          reachable.length === 0
            ? 'unavailable'
            : reachable.length === memberTargets.length
              ? 'available'
              : 'mixed',
        selectable: reachable.length > 0,
        unavailableReason:
          reachable.length === 0
            ? excludedInitiator
              ? 'No other callable endpoint'
              : 'No group member has a callable endpoint'
            : null,
        routes: [],
        memberCount: memberTargets.length,
        reachableMemberCount: reachable.length,
      });
    }
    if (includeDevices) {
      const seen = new Set<string>();
      for (const contact of contacts) {
        for (const device of contact.devices) {
          if (seen.has(device.id)) continue;
          seen.add(device.id);
          const route = this.deviceRoute(device, credentialMap);
          const target: ConsultationTarget = {
            key: `device:${device.id}`,
            sourceType: 'device',
            sourceId: device.id,
            targetType: 'endpoint',
            displayName: device.label,
            detail: `${contact.displayName} · ${device.status}`,
            availability: route?.availability ?? 'unavailable',
            selectable: Boolean(route),
            unavailableReason: route
              ? null
              : 'Device is not provisioned for calls',
            routes: route ? [route] : [],
          };
          results.push(
            initiator?.type === 'device' && initiator.id === device.id
              ? this.unavailableCurrentHostTarget(target)
              : target,
          );
        }
      }
    }

    return results.sort((left, right) => {
      if (left.selectable !== right.selectable) return left.selectable ? -1 : 1;
      return left.displayName.localeCompare(right.displayName);
    });
  }

  async resolve(
    organizationId: string,
    input: TargetInput,
    initiator: TargetPrincipal,
    manager?: EntityManager,
  ): Promise<ResolvedConsultationTargets> {
    const selections = this.normalizeSelections(input);
    if (selections.length === 0) {
      throw new BadRequestException('Choose at least one consultation target');
    }
    const parsed = selections.map((selection) => ({
      ...selection,
      ...this.parseKey(selection.key),
    }));
    const ids = <T extends string>(type: T) =>
      parsed.filter((item) => item.type === type).map((item) => item.id);
    const userIds = ids('user');
    const contactIds = ids('contact');
    const groupIds = ids('group');
    const deviceIds = ids('device');

    const [users, directContacts, groups, directDevices, linkedContacts] =
      await Promise.all([
        this.findUsersByIds(organizationId, userIds, manager),
        this.findContactsByIds(organizationId, contactIds, manager),
        this.findGroupsByIds(organizationId, groupIds, manager),
        this.findDevicesByIds(organizationId, deviceIds, manager),
        userIds.length
          ? this.findContactsByLinkedUsers(organizationId, userIds, manager)
          : [],
      ]);
    this.assertFound('user', userIds, users);
    this.assertFound('contact', contactIds, directContacts);
    this.assertFound('group', groupIds, groups);
    this.assertFound('device', deviceIds, directDevices);

    const allContacts = new Map<string, ContactGraph>();
    for (const contact of [
      ...directContacts,
      ...linkedContacts,
      ...groups.flatMap((group) => group.members as ContactGraph[]),
    ]) {
      allContacts.set(contact.id, contact);
    }
    const missingDeviceContactIds = directDevices
      .map((device) => device.contactId)
      .filter((id) => !allContacts.has(id));
    for (const contact of await this.findContactsByIds(
      organizationId,
      missingDeviceContactIds,
      manager,
    )) {
      allContacts.set(contact.id, contact);
    }
    const allDeviceIds = [
      ...new Set([
        ...directDevices.map((device) => device.id),
        ...[...allContacts.values()].flatMap((contact) =>
          contact.devices.map((device) => device.id),
        ),
      ]),
    ];
    const credentialMap = await this.credentialMap(
      organizationId,
      allDeviceIds,
      manager,
    );
    const usersById = new Map(users.map((user) => [user.id, user]));
    for (const contact of allContacts.values()) {
      if (contact.linkedUser)
        usersById.set(contact.linkedUser.id, contact.linkedUser);
    }
    const contactsByLinkedUser = new Map(
      [...allContacts.values()]
        .filter((contact) => contact.linkedUserId)
        .map((contact) => [contact.linkedUserId!, contact]),
    );
    const invitees = new Map<string, ResolvedConsultationInvitee>();
    const warnings: string[] = [];

    const addContact = (
      contact: ContactGraph,
      selection: ConsultationTargetSelection,
      fromGroup: boolean,
    ): 'added' | 'initiator-only' | 'unavailable' => {
      const allRoutes = this.contactRoutes(contact, credentialMap);
      const otherRoutes = this.withoutInitiatorRoute(allRoutes, initiator);
      const routes = otherRoutes.filter((route) =>
        selection.routeIds?.length
          ? selection.routeIds.includes(route.id)
          : true,
      );
      if (routes.length === 0) {
        const hasOnlyInitiatorRoute =
          allRoutes.length > 0 && otherRoutes.length === 0;
        if (!fromGroup) {
          if (hasOnlyInitiatorRoute) {
            throw new BadRequestException(
              `${contact.displayName} has no other callable endpoint`,
            );
          }
          if (selection.routeIds?.length) {
            throw new BadRequestException(
              `${contact.displayName} has no selected callable endpoint`,
            );
          }
          throw new BadRequestException(
            `${contact.displayName} does not have a callable endpoint`,
          );
        }
        if (!hasOnlyInitiatorRoute) {
          warnings.push(`${contact.displayName} has no callable endpoint`);
        }
        return hasOnlyInitiatorRoute ? 'initiator-only' : 'unavailable';
      }
      this.mergeInvitee(invitees, {
        identityKey: `contact:${contact.id}`,
        userId: contact.linkedUserId,
        contactId: contact.id,
        displayName: contact.displayName,
        routes,
      });
      return 'added';
    };

    for (const selection of parsed) {
      if (selection.type === 'contact') {
        addContact(allContacts.get(selection.id)!, selection, false);
      } else if (selection.type === 'group') {
        const group = groups.find((item) => item.id === selection.id)!;
        let reachableMembers = 0;
        let initiatorOnlyMembers = 0;
        for (const member of group.members as ContactGraph[]) {
          const resolution = addContact(member, selection, true);
          if (resolution === 'added') reachableMembers += 1;
          if (resolution === 'initiator-only') initiatorOnlyMembers += 1;
        }
        if (reachableMembers === 0) {
          throw new BadRequestException(
            initiatorOnlyMembers > 0
              ? `${group.name} has no other callable endpoint`
              : `${group.name} has no reachable members`,
          );
        }
      } else if (selection.type === 'user') {
        const user = usersById.get(selection.id)!;
        const linked = contactsByLinkedUser.get(user.id);
        if (initiator.type === 'user' && user.id === initiator.id) {
          throw new BadRequestException('The host cannot invite themselves');
        }
        const route = this.userRoute(user);
        if (!route) {
          throw new BadRequestException(
            `${user.firstName} ${user.lastName} cannot join consultations`,
          );
        }
        this.mergeInvitee(invitees, {
          identityKey: linked ? `contact:${linked.id}` : `user:${user.id}`,
          userId: user.id,
          contactId: linked?.id ?? null,
          displayName:
            linked?.displayName ?? `${user.firstName} ${user.lastName}`,
          routes: [route],
        });
      } else {
        const device = directDevices.find((item) => item.id === selection.id)!;
        if (initiator.type === 'device' && device.id === initiator.id) {
          throw new BadRequestException('A device cannot invite itself');
        }
        const route = this.deviceRoute(device, credentialMap);
        if (!route) {
          throw new BadRequestException(
            `${device.label} is not provisioned for calls`,
          );
        }
        const contact = allContacts.get(device.contactId)!;
        this.mergeInvitee(invitees, {
          identityKey: `contact:${contact.id}`,
          userId: contact.linkedUserId,
          contactId: contact.id,
          displayName: contact.displayName,
          routes: [route],
        });
      }
    }
    if (invitees.size === 0) {
      throw new BadRequestException(
        'Choose at least one callable consultation target',
      );
    }
    const resolvedInvitees = [...invitees.values()];
    const routes = resolvedInvitees.flatMap((invitee) => invitee.routes);
    return {
      selectedKeys: selections.map((selection) => selection.key),
      invitees: resolvedInvitees,
      warnings: [...new Set(warnings)],
      userIds: routes
        .filter((route) => route.type === 'user')
        .map((route) => route.id),
      deviceIds: routes
        .filter((route) => route.type === 'device')
        .map((route) => route.id),
    };
  }

  async countCallableTargets(organizationId: string) {
    const [contacts, users] = await Promise.all([
      this.findAllContacts(organizationId),
      this.findAllUsers(organizationId),
    ]);
    const credentials = await this.credentialMap(
      organizationId,
      contacts.flatMap((contact) => contact.devices.map((device) => device.id)),
    );
    const linkedUserIds = new Set(
      contacts.flatMap((contact) =>
        contact.linkedUserId ? [contact.linkedUserId] : [],
      ),
    );
    const potentialHosts = users.filter(
      (user) =>
        user.status === UserStatus.Active &&
        user.roles?.some((role) =>
          role.permissions?.some(
            (permission) => permission.key === 'call.create',
          ),
        ),
    );
    const callableContacts = contacts.filter((contact) =>
      potentialHosts.some(
        (host) =>
          this.withoutInitiatorRoute(this.contactRoutes(contact, credentials), {
            type: 'user',
            id: host.id,
          }).length > 0,
      ),
    );
    const standaloneUsers = users.filter(
      (user) =>
        !linkedUserIds.has(user.id) &&
        Boolean(this.userRoute(user)) &&
        potentialHosts.some((host) => host.id !== user.id),
    );
    return callableContacts.length + standaloneUsers.length;
  }

  private isInitiatorRoute(
    route: ConsultationRoute,
    initiator?: TargetPrincipal,
  ) {
    return Boolean(
      initiator && route.type === initiator.type && route.id === initiator.id,
    );
  }

  private withoutInitiatorRoute(
    routes: ConsultationRoute[],
    initiator?: TargetPrincipal,
  ) {
    return routes
      .filter((route) => !this.isInitiatorRoute(route, initiator))
      .map((route, index) => ({ ...route, recommended: index === 0 }));
  }

  private unavailableCurrentHostTarget(
    target: ConsultationTarget,
  ): ConsultationTarget {
    return {
      ...target,
      availability: 'unavailable',
      selectable: false,
      unavailableReason: 'This is the current host',
      routes: [],
    };
  }

  private contactTarget(
    contact: ContactGraph,
    credentials: Map<string, DeviceCredential>,
    initiator?: TargetPrincipal,
  ): ConsultationTarget {
    const allRoutes = this.contactRoutes(contact, credentials);
    const routes = this.withoutInitiatorRoute(allRoutes, initiator);
    const excludedInitiator = routes.length < allRoutes.length;
    const online = routes.filter(
      (route) => route.availability === 'online',
    ).length;
    return {
      key: `contact:${contact.id}`,
      sourceType: 'contact',
      sourceId: contact.id,
      targetType: 'person',
      displayName: contact.displayName,
      detail:
        routes.length === 0
          ? excludedInitiator
            ? 'No other callable endpoint'
            : 'No callable endpoint'
          : `${routes.length}${excludedInitiator ? ' other' : ''} route${
              routes.length === 1 ? '' : 's'
            } · ${online ? `${online} online` : 'offline or portal'}`,
      availability: online
        ? 'online'
        : routes.some((route) => route.type === 'user')
          ? 'available'
          : routes.length
            ? 'offline'
            : 'unavailable',
      selectable: routes.length > 0,
      unavailableReason: routes.length
        ? null
        : excludedInitiator
          ? 'No other callable endpoint'
          : 'No provisioned user or device route',
      routes,
    };
  }

  private contactRoutes(
    contact: ContactGraph,
    credentials: Map<string, DeviceCredential>,
  ) {
    const routes: ConsultationRoute[] = [];
    const userRoute = contact.linkedUser
      ? this.userRoute(contact.linkedUser)
      : null;
    if (userRoute) routes.push(userRoute);
    for (const device of contact.devices) {
      const route = this.deviceRoute(device, credentials);
      if (route) routes.push(route);
    }
    return routes.map((route, index) => ({
      ...route,
      recommended: index === 0,
    }));
  }

  private userRoute(user: User): ConsultationRoute | null {
    if (
      user.status !== UserStatus.Active ||
      !user.roles?.some((role) =>
        role.permissions?.some((permission) => permission.key === 'call.join'),
      )
    ) {
      return null;
    }
    return {
      type: 'user',
      id: user.id,
      label: `${user.firstName} ${user.lastName} · Portal`,
      availability: 'available',
      recommended: true,
    };
  }

  private userUnavailableReason(user: User) {
    if (user.status !== UserStatus.Active) return `User is ${user.status}`;
    return this.userRoute(user)
      ? null
      : 'User does not have consultation join access';
  }

  private deviceRoute(
    device: Device,
    credentials: Map<string, DeviceCredential>,
  ): ConsultationRoute | null {
    const credential = credentials.get(device.id);
    if (
      device.status === DeviceStatus.Unprovisioned ||
      !credential ||
      !credential.capabilities.includes('call')
    ) {
      return null;
    }
    return {
      type: 'device',
      id: device.id,
      label: device.label,
      availability:
        device.status === DeviceStatus.Online ? 'online' : 'offline',
      recommended: device.status === DeviceStatus.Online,
    };
  }

  private mergeInvitee(
    invitees: Map<string, ResolvedConsultationInvitee>,
    incoming: ResolvedConsultationInvitee,
  ) {
    const existing = invitees.get(incoming.identityKey);
    if (!existing) {
      invitees.set(incoming.identityKey, incoming);
      return;
    }
    existing.userId ??= incoming.userId;
    existing.contactId ??= incoming.contactId;
    const routes = new Map(
      existing.routes.map((route) => [`${route.type}:${route.id}`, route]),
    );
    for (const route of incoming.routes)
      routes.set(`${route.type}:${route.id}`, route);
    existing.routes = [...routes.values()];
  }

  private normalizeSelections(
    input: TargetInput,
  ): ConsultationTargetSelection[] {
    const byKey = new Map<string, ConsultationTargetSelection>();
    for (const target of input.targets ?? []) byKey.set(target.key, target);
    for (const id of input.invitedUserIds ?? [])
      byKey.set(`user:${id}`, { key: `user:${id}` });
    for (const id of input.invitedContactIds ?? [])
      byKey.set(`contact:${id}`, { key: `contact:${id}` });
    for (const id of input.invitedGroupIds ?? [])
      byKey.set(`group:${id}`, { key: `group:${id}` });
    for (const id of input.invitedDeviceIds ?? [])
      byKey.set(`device:${id}`, { key: `device:${id}` });
    return [...byKey.values()];
  }

  private parseKey(key: string) {
    const match = /^(user|contact|group|device):(.+)$/.exec(key);
    if (!match) throw new BadRequestException(`Invalid target key: ${key}`);
    return { type: match[1], id: match[2] };
  }

  private assertFound(
    label: string,
    requested: string[],
    found: Array<{ id: string }>,
  ) {
    if (new Set(requested).size !== found.length) {
      throw new BadRequestException(
        `Every selected ${label} must belong to this organization`,
      );
    }
  }

  private async credentialMap(
    organizationId: string,
    deviceIds: string[],
    manager?: EntityManager,
  ) {
    if (deviceIds.length === 0) return new Map<string, DeviceCredential>();
    const repository =
      manager?.getRepository(DeviceCredential) ?? this.credentials;
    const uniqueIds = [...new Set(deviceIds)];
    const chunks = Array.from(
      { length: Math.ceil(uniqueIds.length / 500) },
      (_, index) => uniqueIds.slice(index * 500, (index + 1) * 500),
    );
    const credentials = (
      await Promise.all(
        chunks.map((ids) =>
          repository.find({
            where: { organizationId, deviceId: In(ids) },
          }),
        ),
      )
    ).flat();
    return new Map(
      credentials.map((credential) => [credential.deviceId, credential]),
    );
  }

  private userRelations() {
    return { roles: { permissions: true } } as const;
  }

  private contactRelations() {
    return {
      devices: true,
      linkedUser: { roles: { permissions: true } },
    } as const;
  }

  private groupRelations() {
    return {
      members: {
        devices: true,
        linkedUser: { roles: { permissions: true } },
      },
    } as const;
  }

  private findUsers(
    organizationId: string,
    search?: string,
    take = 100,
    skip = 0,
  ) {
    const query = this.users
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.roles', 'role')
      .leftJoinAndSelect('role.permissions', 'permission')
      .where('user.organizationId = :organizationId', { organizationId })
      .andWhere('user.deletedAt IS NULL');
    if (search) {
      query.andWhere(
        new Brackets((where) =>
          where
            .where('user.firstName ILIKE :search', { search: `%${search}%` })
            .orWhere('user.lastName ILIKE :search', { search: `%${search}%` })
            .orWhere(
              "concat(user.firstName, ' ', user.lastName) ILIKE :search",
              { search: `%${search}%` },
            )
            .orWhere('user.email ILIKE :search', { search: `%${search}%` }),
        ),
      );
    }
    return query
      .orderBy('user.lastName', 'ASC')
      .addOrderBy('user.id', 'ASC')
      .skip(skip)
      .take(take)
      .getMany();
  }

  private findContacts(
    organizationId: string,
    search?: string,
    take = 100,
    skip = 0,
  ) {
    const query = this.contacts
      .createQueryBuilder('contact')
      .leftJoinAndSelect('contact.devices', 'device')
      .leftJoinAndSelect('contact.linkedUser', 'linkedUser')
      .leftJoinAndSelect('linkedUser.roles', 'role')
      .leftJoinAndSelect('role.permissions', 'permission')
      .where('contact.organizationId = :organizationId', { organizationId })
      .andWhere('contact.deletedAt IS NULL');
    if (search) {
      query.andWhere(
        new Brackets((where) =>
          where
            .where('contact.displayName ILIKE :search', {
              search: `%${search}%`,
            })
            .orWhere('contact.email ILIKE :search', { search: `%${search}%` })
            .orWhere('contact.externalRef ILIKE :search', {
              search: `%${search}%`,
            })
            .orWhere('device.label ILIKE :search', { search: `%${search}%` })
            .orWhere('device.internalId ILIKE :search', {
              search: `%${search}%`,
            })
            .orWhere('linkedUser.firstName ILIKE :search', {
              search: `%${search}%`,
            })
            .orWhere('linkedUser.lastName ILIKE :search', {
              search: `%${search}%`,
            })
            .orWhere(
              "concat(linkedUser.firstName, ' ', linkedUser.lastName) ILIKE :search",
              { search: `%${search}%` },
            )
            .orWhere('linkedUser.email ILIKE :search', {
              search: `%${search}%`,
            }),
        ),
      );
    }
    return query
      .orderBy('contact.displayName', 'ASC')
      .addOrderBy('contact.id', 'ASC')
      .skip(skip)
      .take(take)
      .getMany() as Promise<ContactGraph[]>;
  }

  private async findAllUsers(organizationId: string) {
    const results: User[] = [];
    for (let skip = 0; ; skip += 100) {
      const page = await this.findUsers(organizationId, undefined, 100, skip);
      results.push(...page);
      if (page.length < 100) return results;
    }
  }

  private async findAllContacts(organizationId: string) {
    const results: ContactGraph[] = [];
    for (let skip = 0; ; skip += 100) {
      const page = await this.findContacts(
        organizationId,
        undefined,
        100,
        skip,
      );
      results.push(...page);
      if (page.length < 100) return results;
    }
  }

  private findGroups(organizationId: string, search?: string) {
    return this.groups.find({
      where: search
        ? [
            { organizationId, name: ILike(`%${search}%`) },
            { organizationId, description: ILike(`%${search}%`) },
          ]
        : { organizationId },
      relations: this.groupRelations(),
      order: { name: 'ASC' },
      take: 100,
    });
  }

  private findUsersByIds(
    organizationId: string,
    ids: string[],
    manager?: EntityManager,
  ) {
    if (ids.length === 0) return Promise.resolve([]);
    return (manager?.getRepository(User) ?? this.users).find({
      where: { organizationId, id: In([...new Set(ids)]) },
      relations: this.userRelations(),
    });
  }

  private findContactsByIds(
    organizationId: string,
    ids: string[],
    manager?: EntityManager,
  ) {
    if (ids.length === 0) return Promise.resolve([] as ContactGraph[]);
    return (manager?.getRepository(Contact) ?? this.contacts).find({
      where: { organizationId, id: In([...new Set(ids)]) },
      relations: this.contactRelations(),
    }) as Promise<ContactGraph[]>;
  }

  private findContactsByLinkedUsers(
    organizationId: string,
    userIds: string[],
    manager?: EntityManager,
  ) {
    return (manager?.getRepository(Contact) ?? this.contacts).find({
      where: { organizationId, linkedUserId: In([...new Set(userIds)]) },
      relations: this.contactRelations(),
    }) as Promise<ContactGraph[]>;
  }

  private findGroupsByIds(
    organizationId: string,
    ids: string[],
    manager?: EntityManager,
  ) {
    if (ids.length === 0) return Promise.resolve([]);
    return (manager?.getRepository(ContactGroup) ?? this.groups).find({
      where: { organizationId, id: In([...new Set(ids)]) },
      relations: this.groupRelations(),
    });
  }

  private findDevicesByIds(
    organizationId: string,
    ids: string[],
    manager?: EntityManager,
  ) {
    if (ids.length === 0) return Promise.resolve([]);
    return (manager?.getRepository(Device) ?? this.devices).find({
      where: { organizationId, id: In([...new Set(ids)]) },
    });
  }
}
