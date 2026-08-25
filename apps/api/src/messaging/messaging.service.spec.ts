import { NotFoundException } from '@nestjs/common';
import type { Repository, DataSource } from 'typeorm';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  Conversation,
  ConversationParticipant,
  ConversationType,
  ContactGroup,
  Message,
  User,
  UserStatus,
} from '../database/entities';
import type { MessagingGatewayService } from './messaging-gateway.service';
import type { MessageCommandService } from './message-command.service';
import { MessagingService } from './messaging.service';

function chainableCountBuilder(count: number) {
  const builder: Record<string, jest.Mock> = {};
  builder.innerJoin = jest.fn(() => builder);
  builder.where = jest.fn(() => builder);
  builder.andWhere = jest.fn(() => builder);
  builder.getCount = jest.fn().mockResolvedValue(count);
  return builder;
}

function buildHarness(people: Array<{ id: string; status: UserStatus }>) {
  const currentUser = {
    id: 'user-1',
    organizationId: 'org-1',
    permissions: [],
  } as unknown as AuthenticatedUser;

  const conversationRow = {
    id: 'conversation-1',
    organizationId: 'org-1',
    type: ConversationType.Direct,
    title: null,
    directKey: null,
    createdAt: new Date(),
    lastMessageAt: null,
    participants: people.map((person) => ({
      id: `participant-${person.id}`,
      userId: person.id,
      lastReadAt: null,
      user: {
        id: person.id,
        firstName: 'First',
        lastName: 'Last',
        email: `${person.id}@example.com`,
      },
    })),
  } as unknown as Conversation;

  const conversations = {
    findOne: jest
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValue(conversationRow),
  } as unknown as Repository<Conversation>;
  const participants = {} as unknown as Repository<ConversationParticipant>;
  const messages = {
    findOne: jest.fn().mockResolvedValue(null),
    createQueryBuilder: jest.fn(() => chainableCountBuilder(0)),
  } as unknown as Repository<Message>;
  const users = {
    // Mirrors `status: In(MESSAGEABLE_STATUSES)` filtering out disabled rows
    // the way Postgres would.
    find: jest
      .fn()
      .mockResolvedValue(
        people.filter((person) => person.status !== UserStatus.Disabled),
      ),
  } as unknown as Repository<User>;
  const contactGroups = {} as unknown as Repository<ContactGroup>;
  const dataSource = {
    transaction: jest.fn((callback: (manager: unknown) => unknown) => {
      const manager = {
        getRepository: () => ({
          save: (value: Record<string, unknown>) =>
            Promise.resolve({
              id: 'conversation-1',
              createdAt: new Date(),
              ...value,
            }),
        }),
      };
      return callback(manager);
    }),
  } as unknown as DataSource;
  const publishConversationEvent = jest.fn().mockResolvedValue(undefined);
  const gateway = {
    publishConversationEvent,
  } as unknown as MessagingGatewayService;
  const messageCommands = {} as unknown as MessageCommandService;

  const service = new MessagingService(
    conversations,
    participants,
    messages,
    users,
    contactGroups,
    dataSource,
    messageCommands,
    gateway,
  );
  return { service, currentUser, publishConversationEvent };
}

describe('MessagingService.create', () => {
  it('starts a direct conversation with an invited (not-yet-active) workspace member', async () => {
    const { service, currentUser, publishConversationEvent } = buildHarness([
      { id: 'user-1', status: UserStatus.Active },
      { id: 'user-2', status: UserStatus.Invited },
    ]);

    const conversation = await service.create(currentUser, {
      type: ConversationType.Direct,
      participantUserIds: ['user-2'],
    });

    expect(conversation.id).toBe('conversation-1');
    expect(publishConversationEvent).toHaveBeenCalledWith(
      'org-1',
      expect.arrayContaining(['user-1', 'user-2']),
      'conversation.created',
      expect.anything(),
    );
  });

  it('rejects a disabled workspace member as a participant', async () => {
    const { service, currentUser } = buildHarness([
      { id: 'user-1', status: UserStatus.Active },
      { id: 'user-2', status: UserStatus.Disabled },
    ]);

    await expect(
      service.create(currentUser, {
        type: ConversationType.Direct,
        participantUserIds: ['user-2'],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
