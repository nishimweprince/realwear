import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  Conversation,
  ConversationParticipant,
  Message,
  OrganizationStatus,
  User,
  UserStatus,
} from '../database/entities';
import type { SendMessageDto } from './dto/messaging.dto';

export interface MessageCommandResult {
  message: {
    id: string;
    conversationId: string;
    clientMessageId: string;
    body: string;
    createdAt: string;
    sender: { id: string; firstName: string; lastName: string };
    readByUserIds: string[];
  };
  created: boolean;
  recipientUserIds: string[];
}

@Injectable()
export class MessageCommandService {
  constructor(
    @InjectRepository(ConversationParticipant)
    private readonly participants: Repository<ConversationParticipant>,
    @InjectRepository(Message)
    private readonly messages: Repository<Message>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
  ) {}

  async send(
    caller: AuthenticatedUser,
    conversationId: string,
    input: SendMessageDto,
  ): Promise<MessageCommandResult> {
    this.validate(conversationId, input);
    const user = await this.users.findOne({
      where: {
        id: caller.id,
        organizationId: caller.organizationId,
        status: UserStatus.Active,
      },
      relations: { organization: true, roles: true },
    });
    if (
      !user ||
      user.organization.status !== OrganizationStatus.Active ||
      !user.roles.some((role) =>
        role.permissions.some(
          (permission) => permission.key === 'message.send',
        ),
      )
    ) {
      throw new ForbiddenException('Message sending is not allowed');
    }
    const membership = await this.participants.findOne({
      where: {
        organizationId: caller.organizationId,
        conversationId,
        userId: caller.id,
      },
    });
    if (!membership) throw new NotFoundException('Conversation not found');

    const existing = await this.messages.findOne({
      where: {
        organizationId: caller.organizationId,
        senderUserId: caller.id,
        clientMessageId: input.clientMessageId,
      },
      relations: { sender: true },
    });
    if (existing) {
      return {
        message: this.present(existing),
        created: false,
        recipientUserIds: [caller.id],
      };
    }

    let message: Message;
    try {
      message = await this.dataSource.transaction(async (manager) => {
        const saved = await manager.getRepository(Message).save({
          organizationId: caller.organizationId,
          conversationId,
          senderUserId: caller.id,
          clientMessageId: input.clientMessageId,
          body: input.body.trim(),
        });
        await manager
          .getRepository(Conversation)
          .update(
            { id: conversationId, organizationId: caller.organizationId },
            { lastMessageAt: saved.createdAt },
          );
        return saved;
      });
    } catch (error) {
      if (!this.isUniqueViolation(error)) throw error;
      const duplicate = await this.messages.findOne({
        where: {
          organizationId: caller.organizationId,
          senderUserId: caller.id,
          clientMessageId: input.clientMessageId,
        },
        relations: { sender: true },
      });
      if (!duplicate) throw error;
      return {
        message: this.present(duplicate),
        created: false,
        recipientUserIds: [caller.id],
      };
    }
    message.sender = user;
    return {
      message: this.present(message),
      created: true,
      recipientUserIds: await this.conversationMemberIds(
        caller.organizationId,
        conversationId,
      ),
    };
  }

  private validate(conversationId: string, input: SendMessageDto) {
    const uuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuid.test(conversationId) || !uuid.test(input.clientMessageId)) {
      throw new BadRequestException('Invalid message identifier');
    }
    if (typeof input.body !== 'string') {
      throw new BadRequestException('Message body is required');
    }
    const body = input.body.trim();
    if (body.length < 1 || body.length > 4000) {
      throw new BadRequestException(
        'Message body must contain between 1 and 4000 characters',
      );
    }
  }

  private conversationMemberIds(
    organizationId: string,
    conversationId: string,
  ) {
    return this.participants
      .find({ where: { organizationId, conversationId } })
      .then((rows) => rows.map((row) => row.userId));
  }

  private present(message: Message) {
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
      readByUserIds: [],
    };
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
