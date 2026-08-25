import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, In, Repository } from 'typeorm';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  ContactGroup,
  Conversation,
  ConversationParticipant,
  ConversationType,
  Message,
  User,
  UserStatus,
} from '../database/entities';
import {
  CreateConversationDto,
  MarkConversationReadDto,
  MessagingCursorQueryDto,
  SendMessageDto,
} from './dto/messaging.dto';
import { MessagingGatewayService } from './messaging-gateway.service';

type CursorValue = { at: string; id: string };

// Invited workspace members haven't signed in yet, but they can still be
// messaged — the conversation and messages are waiting for them once they
// activate their account. Disabled members remain ineligible.
const MESSAGEABLE_STATUSES = [UserStatus.Active, UserStatus.Invited];

@Injectable()
export class MessagingService {
  constructor(
    @InjectRepository(Conversation)
    private readonly conversations: Repository<Conversation>,
    @InjectRepository(ConversationParticipant)
    private readonly participants: Repository<ConversationParticipant>,
    @InjectRepository(Message)
    private readonly messages: Repository<Message>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(ContactGroup)
    private readonly contactGroups: Repository<ContactGroup>,
    private readonly dataSource: DataSource,
    private readonly gateway: MessagingGatewayService,
  ) {}

  async directory(user: AuthenticatedUser) {
    const [people, groups] = await Promise.all([
      this.users
        .createQueryBuilder('user')
        .leftJoin(
          'contacts',
          'contact',
          'contact."linkedUserId" = user.id AND contact."deletedAt" IS NULL',
        )
        .select([
          'user.id AS id',
          '"user"."firstName" AS "firstName"',
          '"user"."lastName" AS "lastName"',
          'user.email AS email',
          'user.status AS status',
          'contact.id AS "contactId"',
          'contact."displayName" AS "contactDisplayName"',
        ])
        .where('"user"."organizationId" = :organizationId', {
          organizationId: user.organizationId,
        })
        .andWhere('user.status IN (:...statuses)', {
          statuses: MESSAGEABLE_STATUSES,
        })
        .andWhere('"user"."deletedAt" IS NULL')
        .orderBy('"user"."firstName"', 'ASC')
        .addOrderBy('"user"."lastName"', 'ASC')
        .getRawMany<{
          id: string;
          firstName: string;
          lastName: string;
          email: string;
          status: UserStatus;
          contactId: string | null;
          contactDisplayName: string | null;
        }>(),
      this.contactGroups.find({
        where: { organizationId: user.organizationId },
        relations: { members: { linkedUser: true } },
        order: { name: 'ASC' },
      }),
    ]);
    return {
      people: people.map((person) => ({
        ...person,
        isCurrentUser: person.id === user.id,
      })),
      groups: groups.map((group) => ({
        id: group.id,
        name: group.name,
        participantUserIds: group.members
          .filter(
            (contact) =>
              contact.linkedUser &&
              MESSAGEABLE_STATUSES.includes(contact.linkedUser.status) &&
              contact.linkedUserId !== user.id,
          )
          .map((contact) => contact.linkedUserId!),
      })),
    };
  }

  async create(user: AuthenticatedUser, input: CreateConversationDto) {
    const participantIds = new Set(input.participantUserIds);
    participantIds.add(user.id);
    if (input.participantContactGroupIds?.length) {
      const groups = await this.contactGroups.find({
        where: {
          id: In(input.participantContactGroupIds),
          organizationId: user.organizationId,
        },
        relations: { members: { linkedUser: true } },
      });
      if (groups.length !== input.participantContactGroupIds.length) {
        throw new NotFoundException(
          'One or more contact groups were not found',
        );
      }
      for (const group of groups) {
        for (const contact of group.members) {
          if (
            contact.linkedUser &&
            MESSAGEABLE_STATUSES.includes(contact.linkedUser.status)
          ) {
            participantIds.add(contact.linkedUserId!);
          }
        }
      }
    }
    const people = await this.users.find({
      where: {
        id: In([...participantIds]),
        organizationId: user.organizationId,
        status: In(MESSAGEABLE_STATUSES),
      },
    });
    if (people.length !== participantIds.size) {
      throw new NotFoundException(
        'One or more participants are not eligible workspace users',
      );
    }
    if (input.type === ConversationType.Direct && people.length !== 2) {
      throw new BadRequestException(
        'A direct conversation must contain exactly two people',
      );
    }
    if (input.type === ConversationType.Group && people.length < 2) {
      throw new BadRequestException(
        'A group conversation must contain at least two people',
      );
    }

    const directKey =
      input.type === ConversationType.Direct
        ? [...participantIds].sort().join(':')
        : null;
    const existing = directKey
      ? await this.conversations.findOne({
          where: { organizationId: user.organizationId, directKey },
        })
      : null;
    if (existing) return this.get(user, existing.id);

    let conversation: Conversation;
    try {
      conversation = await this.dataSource.transaction(async (manager) => {
        const saved = await manager.getRepository(Conversation).save({
          organizationId: user.organizationId,
          type: input.type,
          title:
            input.type === ConversationType.Group ? input.title!.trim() : null,
          directKey,
          createdByUserId: user.id,
          lastMessageAt: null,
        });
        const joinedAt = new Date();
        await manager.getRepository(ConversationParticipant).save(
          people.map((person) => ({
            organizationId: user.organizationId,
            conversationId: saved.id,
            userId: person.id,
            lastReadMessageId: null,
            lastReadAt: joinedAt,
          })),
        );
        return saved;
      });
    } catch (error) {
      if (directKey && this.isUniqueViolation(error)) {
        const match = await this.conversations.findOne({
          where: { organizationId: user.organizationId, directKey },
        });
        if (match) return this.get(user, match.id);
      }
      throw error;
    }

    const created = await this.get(user, conversation.id);
    await this.gateway.publishConversationEvent(
      user.organizationId,
      [...participantIds],
      'conversation.created',
      { conversation: created },
    );
    return created;
  }

  async list(user: AuthenticatedUser, query: MessagingCursorQueryDto) {
    const cursor = this.decodeCursor(query.cursor);
    const builder = this.participants
      .createQueryBuilder('membership')
      .innerJoinAndSelect('membership.conversation', 'conversation')
      .leftJoinAndSelect(
        'conversation.participants',
        'participant',
        'participant."deletedAt" IS NULL',
      )
      .leftJoinAndSelect('participant.user', 'participantUser')
      .where('membership."organizationId" = :organizationId', {
        organizationId: user.organizationId,
      })
      .andWhere('membership."userId" = :userId', { userId: user.id })
      .andWhere('membership."deletedAt" IS NULL')
      .andWhere('conversation."deletedAt" IS NULL')
      .addSelect(
        'COALESCE(conversation."lastMessageAt", conversation."createdAt")',
        'conversation_sort_at',
      );
    if (cursor) {
      builder.andWhere(
        new Brackets((where) => {
          where
            .where(
              'COALESCE(conversation."lastMessageAt", conversation."createdAt") < :cursorAt',
              { cursorAt: cursor.at },
            )
            .orWhere(
              '(COALESCE(conversation."lastMessageAt", conversation."createdAt") = :cursorAt AND conversation.id < :cursorId)',
              { cursorAt: cursor.at, cursorId: cursor.id },
            );
        }),
      );
    }
    const memberships = await builder
      .orderBy('conversation_sort_at', 'DESC')
      .addOrderBy('conversation.id', 'DESC')
      .take(query.limit + 1)
      .getMany();
    const hasMore = memberships.length > query.limit;
    const page = memberships.slice(0, query.limit);
    const conversationIds = page.map((entry) => entry.conversationId);
    const [latestMessages, unreadRows] = conversationIds.length
      ? await Promise.all([
          this.messages
            .createQueryBuilder('message')
            .distinctOn(['message.conversationId'])
            .leftJoinAndSelect('message.sender', 'sender')
            .where('message."conversationId" IN (:...conversationIds)', {
              conversationIds,
            })
            .andWhere('message."deletedAt" IS NULL')
            .orderBy('message."conversationId"', 'ASC')
            .addOrderBy('message."createdAt"', 'DESC')
            .addOrderBy('message.id', 'DESC')
            .getMany(),
          this.messages
            .createQueryBuilder('message')
            .innerJoin(
              ConversationParticipant,
              'membership',
              'membership."conversationId" = message."conversationId" AND membership."userId" = :userId AND membership."deletedAt" IS NULL',
              { userId: user.id },
            )
            .select('message."conversationId"', 'conversationId')
            .addSelect('COUNT(*)::int', 'count')
            .where('message."conversationId" IN (:...conversationIds)', {
              conversationIds,
            })
            .andWhere('message."senderUserId" <> :userId', { userId: user.id })
            .andWhere(
              '(membership."lastReadAt" IS NULL OR message."createdAt" > membership."lastReadAt")',
            )
            .andWhere('message."deletedAt" IS NULL')
            .groupBy('message."conversationId"')
            .getRawMany<{ conversationId: string; count: number }>(),
        ])
      : [[], []];
    const latestByConversation = new Map(
      latestMessages.map((message) => [message.conversationId, message]),
    );
    const unreadByConversation = new Map(
      unreadRows.map((row) => [row.conversationId, Number(row.count)]),
    );
    const data = page.map((membership) =>
      this.presentConversation(
        membership.conversation,
        user.id,
        latestByConversation.get(membership.conversationId) ?? null,
        unreadByConversation.get(membership.conversationId) ?? 0,
      ),
    );
    const last = page.at(-1)?.conversation;
    return {
      data,
      nextCursor:
        hasMore && last
          ? this.encodeCursor({
              at: (last.lastMessageAt ?? last.createdAt).toISOString(),
              id: last.id,
            })
          : null,
    };
  }

  async get(user: AuthenticatedUser, id: string) {
    const conversation = await this.conversations.findOne({
      where: { id, organizationId: user.organizationId },
      relations: { participants: { user: true } },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');
    if (!conversation.participants.some((entry) => entry.userId === user.id)) {
      throw new ForbiddenException('You are not a member of this conversation');
    }
    const latest = await this.messages.findOne({
      where: { conversationId: id, organizationId: user.organizationId },
      relations: { sender: true },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
    const unreadCount = await this.unreadForConversation(user, id);
    return this.presentConversation(conversation, user.id, latest, unreadCount);
  }

  async history(
    user: AuthenticatedUser,
    conversationId: string,
    query: MessagingCursorQueryDto,
  ) {
    const membership = await this.requireMembership(user, conversationId);
    const cursor = this.decodeCursor(query.cursor);
    const builder = this.messages
      .createQueryBuilder('message')
      .leftJoinAndSelect('message.sender', 'sender')
      .where('message."organizationId" = :organizationId', {
        organizationId: user.organizationId,
      })
      .andWhere('message."conversationId" = :conversationId', {
        conversationId,
      })
      .andWhere('message."deletedAt" IS NULL');
    if (cursor) {
      builder.andWhere(
        new Brackets((where) => {
          where
            .where('message."createdAt" < :cursorAt', { cursorAt: cursor.at })
            .orWhere(
              '(message."createdAt" = :cursorAt AND message.id < :cursorId)',
              { cursorAt: cursor.at, cursorId: cursor.id },
            );
        }),
      );
    }
    const rows = await builder
      .orderBy('message.createdAt', 'DESC')
      .addOrderBy('message.id', 'DESC')
      .take(query.limit + 1)
      .getMany();
    const hasMore = rows.length > query.limit;
    const page = rows.slice(0, query.limit);
    const receipts = await this.participants.find({
      where: { conversationId, organizationId: user.organizationId },
    });
    const data = page.map((message) => this.presentMessage(message, receipts));
    const last = page.at(-1);
    return {
      data,
      nextCursor:
        hasMore && last
          ? this.encodeCursor({ at: last.createdAt.toISOString(), id: last.id })
          : null,
      lastReadAt: membership.lastReadAt?.toISOString() ?? null,
    };
  }

  async send(
    user: AuthenticatedUser,
    conversationId: string,
    input: SendMessageDto,
  ) {
    await this.requireMembership(user, conversationId);
    const existing = await this.messages.findOne({
      where: {
        organizationId: user.organizationId,
        senderUserId: user.id,
        clientMessageId: input.clientMessageId,
      },
      relations: { sender: true },
    });
    if (existing) return this.presentMessage(existing, []);

    let message: Message;
    try {
      message = await this.dataSource.transaction(async (manager) => {
        const saved = await manager.getRepository(Message).save({
          organizationId: user.organizationId,
          conversationId,
          senderUserId: user.id,
          clientMessageId: input.clientMessageId,
          body: input.body.trim(),
        });
        await manager
          .getRepository(Conversation)
          .update(
            { id: conversationId, organizationId: user.organizationId },
            { lastMessageAt: saved.createdAt },
          );
        return saved;
      });
    } catch (error) {
      if (!this.isUniqueViolation(error)) throw error;
      const duplicate = await this.messages.findOne({
        where: {
          organizationId: user.organizationId,
          senderUserId: user.id,
          clientMessageId: input.clientMessageId,
        },
        relations: { sender: true },
      });
      if (!duplicate)
        throw new ConflictException('Message could not be reconciled');
      return this.presentMessage(duplicate, []);
    }
    message.sender = await this.users.findOneByOrFail({ id: user.id });
    const recipients = await this.conversationMemberIds(
      user.organizationId,
      conversationId,
    );
    const presented = this.presentMessage(message, []);
    await this.gateway.publishConversationEvent(
      user.organizationId,
      recipients,
      'message.created',
      { conversationId, message: presented },
    );
    return presented;
  }

  async markRead(
    user: AuthenticatedUser,
    conversationId: string,
    input: MarkConversationReadDto,
  ) {
    const membership = await this.requireMembership(user, conversationId);
    const message = await this.messages.findOne({
      where: {
        id: input.messageId,
        conversationId,
        organizationId: user.organizationId,
      },
    });
    if (!message) throw new NotFoundException('Message not found');
    if (!membership.lastReadAt || membership.lastReadAt < message.createdAt) {
      membership.lastReadMessageId = message.id;
      membership.lastReadAt = message.createdAt;
      await this.participants.save(membership);
    }
    const recipients = await this.conversationMemberIds(
      user.organizationId,
      conversationId,
    );
    await this.gateway.publishConversationEvent(
      user.organizationId,
      recipients,
      'message.receipt.updated',
      {
        conversationId,
        userId: user.id,
        messageId: message.id,
        readAt: message.createdAt.toISOString(),
      },
    );
    return {
      conversationId,
      unreadCount: await this.unreadForConversation(user, conversationId),
    };
  }

  async unreadCount(user: AuthenticatedUser) {
    const row = await this.messages
      .createQueryBuilder('message')
      .innerJoin(
        ConversationParticipant,
        'membership',
        'membership."conversationId" = message."conversationId" AND membership."userId" = :userId AND membership."deletedAt" IS NULL',
        { userId: user.id },
      )
      .select('COUNT(*)::int', 'count')
      .where('message."organizationId" = :organizationId', {
        organizationId: user.organizationId,
      })
      .andWhere('message."senderUserId" <> :userId', { userId: user.id })
      .andWhere(
        '(membership."lastReadAt" IS NULL OR message."createdAt" > membership."lastReadAt")',
      )
      .andWhere('message."deletedAt" IS NULL')
      .getRawOne<{ count: number }>();
    return { count: Number(row?.count ?? 0) };
  }

  private async unreadForConversation(
    user: AuthenticatedUser,
    conversationId: string,
  ) {
    const result = await this.messages
      .createQueryBuilder('message')
      .innerJoin(
        ConversationParticipant,
        'membership',
        'membership."conversationId" = message."conversationId" AND membership."userId" = :userId AND membership."deletedAt" IS NULL',
        { userId: user.id },
      )
      .where('message."conversationId" = :conversationId', { conversationId })
      .andWhere('message."senderUserId" <> :userId', { userId: user.id })
      .andWhere(
        '(membership."lastReadAt" IS NULL OR message."createdAt" > membership."lastReadAt")',
      )
      .andWhere('message."deletedAt" IS NULL')
      .getCount();
    return result;
  }

  private async requireMembership(
    user: AuthenticatedUser,
    conversationId: string,
  ) {
    const membership = await this.participants.findOne({
      where: {
        organizationId: user.organizationId,
        conversationId,
        userId: user.id,
      },
    });
    if (!membership) {
      throw new ForbiddenException('You are not a member of this conversation');
    }
    return membership;
  }

  private conversationMemberIds(
    organizationId: string,
    conversationId: string,
  ) {
    return this.participants
      .find({ where: { organizationId, conversationId } })
      .then((rows) => rows.map((row) => row.userId));
  }

  private presentConversation(
    conversation: Conversation,
    currentUserId: string,
    latestMessage: Message | null,
    unreadCount: number,
  ) {
    const participants = (conversation.participants ?? []).map((entry) => ({
      id: entry.user.id,
      firstName: entry.user.firstName,
      lastName: entry.user.lastName,
      email: entry.user.email,
      lastReadAt: entry.lastReadAt?.toISOString() ?? null,
    }));
    const other = participants.find((entry) => entry.id !== currentUserId);
    return {
      id: conversation.id,
      type: conversation.type,
      title:
        conversation.type === ConversationType.Direct
          ? other
            ? `${other.firstName} ${other.lastName}`
            : 'Direct conversation'
          : conversation.title,
      createdAt: conversation.createdAt.toISOString(),
      lastMessageAt: conversation.lastMessageAt?.toISOString() ?? null,
      participants,
      latestMessage: latestMessage
        ? this.presentMessage(latestMessage, conversation.participants ?? [])
        : null,
      unreadCount,
    };
  }

  private presentMessage(
    message: Message,
    receipts: ConversationParticipant[],
  ) {
    return {
      id: message.id,
      conversationId: message.conversationId,
      clientMessageId: message.clientMessageId,
      body: message.body,
      createdAt: message.createdAt.toISOString(),
      sender: {
        id: message.sender.id,
        firstName: message.sender.firstName,
        lastName: message.sender.lastName,
      },
      readByUserIds: receipts
        .filter(
          (receipt) =>
            receipt.userId !== message.senderUserId &&
            receipt.lastReadAt &&
            receipt.lastReadAt >= message.createdAt,
        )
        .map((receipt) => receipt.userId),
    };
  }

  private encodeCursor(value: CursorValue) {
    return Buffer.from(JSON.stringify(value)).toString('base64url');
  }

  private decodeCursor(value: string | undefined): CursorValue | null {
    if (!value) return null;
    try {
      const parsed = JSON.parse(
        Buffer.from(value, 'base64url').toString('utf8'),
      ) as CursorValue;
      if (!parsed.at || !parsed.id || Number.isNaN(Date.parse(parsed.at))) {
        throw new Error('invalid');
      }
      return parsed;
    } catch {
      throw new BadRequestException('Cursor is invalid');
    }
  }

  private isUniqueViolation(error: unknown) {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === '23505'
    );
  }
}
