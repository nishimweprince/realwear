import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { PageQueryDto } from '../common/dto/page-query.dto';
import { TenantContext } from '../common/tenant/tenant-context';
import { CallsService } from './calls.service';
import {
  CompleteScreenshotDto,
  CreateCallDto,
  LeaveCallDto,
  RespondInvitationDto,
} from './dto/call.dto';
import { ConsultationTargetQueryDto } from './dto/consultation-target.dto';

@Controller('calls')
export class CallsController {
  constructor(
    private readonly calls: CallsService,
    private readonly tenant: TenantContext,
  ) {}

  @Post()
  @RequirePermissions('call.create')
  create(
    @Body() input: CreateCallDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.calls.create(this.tenant.organizationId, user, input, {
      id: user.id,
      ip: request.ip,
      userAgent: request.get('user-agent'),
    });
  }

  @Get()
  @RequirePermissions('call.view')
  list(@Query() query: PageQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.calls.list(this.tenant.organizationId, query, user);
  }

  @Get('targets')
  @RequirePermissions('call.create')
  targets(
    @Query() query: ConsultationTargetQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.calls.targets(
      this.tenant.organizationId,
      query.search,
      query.includeDevices,
      user,
    );
  }

  @Post('preview')
  @RequirePermissions('call.create')
  preview(
    @Body() input: CreateCallDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.calls.preview(this.tenant.organizationId, user, input);
  }

  @Get('invitations')
  @RequirePermissions('call.join')
  invitations(@CurrentUser() user: AuthenticatedUser) {
    return this.calls.listInvitations(this.tenant.organizationId, user.id);
  }

  @Get('queue')
  @RequirePermissions('call.join')
  queue(@CurrentUser() user: AuthenticatedUser) {
    return this.calls.listQueue(this.tenant.organizationId, user.id);
  }

  @Post(':id/join')
  @RequirePermissions('call.join')
  join(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.calls.join(this.tenant.organizationId, id, user);
  }

  @Post(':id/leave')
  @RequirePermissions('call.join')
  leave(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: LeaveCallDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.calls.leaveAsUser(
      this.tenant.organizationId,
      id,
      user.id,
      input.switchToCallId,
      { id: user.id, ip: request.ip, userAgent: request.get('user-agent') },
    );
  }

  @Post(':id/invitations/me/respond')
  @RequirePermissions('call.join')
  respond(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: RespondInvitationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.calls.respond(
      this.tenant.organizationId,
      id,
      user.id,
      input.response,
    );
  }

  @Post(':id/end')
  @RequirePermissions('call.end')
  end(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.calls.end(this.tenant.organizationId, id, {
      id: user.id,
      ip: request.ip,
      userAgent: request.get('user-agent'),
    });
  }

  @Post(':id/force-end')
  @RequirePermissions('call.end')
  forceEnd(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.calls.forceEnd(this.tenant.organizationId, id, {
      id: user.id,
      ip: request.ip,
      userAgent: request.get('user-agent'),
    });
  }

  @Post(':id/screenshots')
  @RequirePermissions('asset.capture')
  screenshot(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.calls.createScreenshot(this.tenant.organizationId, id, {
      id: user.id,
    });
  }

  @Post(':id/screenshots/:assetId/complete')
  @RequirePermissions('asset.capture')
  completeScreenshot(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @Body() input: CompleteScreenshotDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.calls.completeScreenshot(
      this.tenant.organizationId,
      id,
      assetId,
      input,
      { id: user.id },
    );
  }

  @Get(':id')
  @RequirePermissions('call.view')
  get(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.calls.get(this.tenant.organizationId, id, user, {
      id: user.id,
      ip: request.ip,
      userAgent: request.get('user-agent'),
    });
  }

  @Get(':id/participants')
  @RequirePermissions('call.view')
  participants(@Param('id', ParseUUIDPipe) id: string) {
    return this.calls.listParticipants(this.tenant.organizationId, id);
  }

  @Get(':id/assets')
  @RequirePermissions('call.view', 'asset.view')
  assets(@Param('id', ParseUUIDPipe) id: string) {
    return this.calls.listAssets(this.tenant.organizationId, id);
  }
}
