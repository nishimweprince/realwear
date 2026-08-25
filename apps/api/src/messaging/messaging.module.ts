import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  ContactGroup,
  Conversation,
  ConversationParticipant,
  Message,
  MessagingSocketTicket,
  User,
} from '../database/entities';
import { MessagingController } from './messaging.controller';
import { MessageCommandService } from './message-command.service';
import { MessagingGatewayService } from './messaging-gateway.service';
import { MessagingService } from './messaging.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ContactGroup,
      Conversation,
      ConversationParticipant,
      Message,
      MessagingSocketTicket,
      User,
    ]),
  ],
  controllers: [MessagingController],
  providers: [MessagingService, MessageCommandService, MessagingGatewayService],
  exports: [MessagingService, MessagingGatewayService],
})
export class MessagingModule {}
