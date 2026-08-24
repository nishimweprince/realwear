import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  CreateConversationDto,
  MarkConversationReadDto,
  MessagingCursorQueryDto,
  SendMessageDto,
} from './dto/messaging.dto';
import { MessagingGatewayService } from './messaging-gateway.service';
import { MessagingService } from './messaging.service';

@Controller('messaging')
@ApiTags('Messaging')
export class MessagingController {
  constructor(
    private readonly messaging: MessagingService,
    private readonly gateway: MessagingGatewayService,
  ) {}

  @Get('directory')
  @ApiOperation({ summary: 'List active workspace messaging participants' })
  @RequirePermissions('conversation.create')
  directory(@CurrentUser() user: AuthenticatedUser) {
    return this.messaging.directory(user);
  }

  @Get('conversations')
  @ApiOperation({ summary: 'List the current user conversations' })
  @RequirePermissions('message.read')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: MessagingCursorQueryDto,
  ) {
    return this.messaging.list(user, query);
  }

  @Post('conversations')
  @ApiOperation({ summary: 'Create or resolve a workspace conversation' })
  @RequirePermissions('conversation.create')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: CreateConversationDto,
  ) {
    return this.messaging.create(user, input);
  }

  @Get('conversations/:id')
  @RequirePermissions('message.read')
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.messaging.get(user, id);
  }

  @Get('conversations/:id/messages')
  @ApiOperation({ summary: 'Read cursor-paginated message history' })
  @RequirePermissions('message.read')
  history(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: MessagingCursorQueryDto,
  ) {
    return this.messaging.history(user, id, query);
  }

  @Post('conversations/:id/messages')
  @ApiOperation({ summary: 'Persist an idempotent workspace message' })
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @RequirePermissions('message.send')
  send(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: SendMessageDto,
  ) {
    return this.messaging.send(user, id, input);
  }

  @Patch('conversations/:id/read')
  @ApiOperation({ summary: 'Advance the current user read cursor' })
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @RequirePermissions('message.read')
  markRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: MarkConversationReadDto,
  ) {
    return this.messaging.markRead(user, id, input);
  }

  @Get('unread-count')
  @RequirePermissions('message.read')
  unreadCount(@CurrentUser() user: AuthenticatedUser) {
    return this.messaging.unreadCount(user);
  }

  @Post('gateway-ticket')
  @ApiOperation({ summary: 'Issue a short-lived one-use WebSocket ticket' })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @RequirePermissions('message.read')
  gatewayTicket(@CurrentUser() user: AuthenticatedUser) {
    return this.gateway.issueTicket(user);
  }
}
