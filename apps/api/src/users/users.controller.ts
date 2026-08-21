import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { PageQueryDto } from '../common/dto/page-query.dto';
import { TenantContext } from '../common/tenant/tenant-context';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService } from './users.service';

@Controller('users')
@ApiTags('Users')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly tenant: TenantContext,
  ) {}

  @Get()
  @RequirePermissions('user.read')
  list(@Query() query: PageQueryDto) {
    return this.users.list(this.tenant.organizationId, query);
  }

  @Post()
  @RequirePermissions('user.create', 'role.assign')
  @ApiOperation({ summary: 'Invite a tenant user with initial roles' })
  @ApiCreatedResponse({ description: 'Invited user and safe delivery state' })
  @ApiConflictResponse({
    description: 'Email already belongs to a tenant user',
  })
  create(
    @Body() input: CreateUserDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.users.create(this.tenant.organizationId, input, actor);
  }

  @Post(':id/invitation/resend')
  @RequirePermissions('user.create', 'role.assign')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Replace and resend an outstanding invitation' })
  @ApiCreatedResponse({
    description: 'New invitation delivery state; no raw token',
  })
  @ApiNotFoundResponse({ description: 'Tenant-scoped user not found' })
  resendInvitation(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.users.resendInvitation(this.tenant.organizationId, id, actor);
  }

  @Post(':id/invitation/revoke')
  @RequirePermissions('user.update')
  @ApiOperation({ summary: 'Revoke every outstanding invitation for a user' })
  @ApiCreatedResponse({ description: 'Invitation revoked' })
  @ApiNotFoundResponse({ description: 'Tenant-scoped user not found' })
  revokeInvitation(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.users.revokeInvitation(this.tenant.organizationId, id, actor);
  }

  @Get(':id')
  @RequirePermissions('user.read')
  get(@Param('id') id: string) {
    return this.users.get(this.tenant.organizationId, id);
  }

  @Patch(':id')
  @RequirePermissions('user.update')
  update(
    @Param('id') id: string,
    @Body() input: UpdateUserDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.users.update(this.tenant.organizationId, id, input, actor);
  }

  @Delete(':id')
  @RequirePermissions('user.delete')
  @HttpCode(204)
  remove(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.users.remove(this.tenant.organizationId, id, actor.id);
  }
}
