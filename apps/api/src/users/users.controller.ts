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
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { PageQueryDto } from '../common/dto/page-query.dto';
import { TenantContext } from '../common/tenant/tenant-context';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService } from './users.service';

@Controller('users')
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
  @RequirePermissions('user.create')
  create(@Body() input: CreateUserDto) {
    return this.users.create(this.tenant.organizationId, input);
  }

  @Get(':id')
  @RequirePermissions('user.read')
  get(@Param('id') id: string) {
    return this.users.get(this.tenant.organizationId, id);
  }

  @Patch(':id')
  @RequirePermissions('user.update')
  update(@Param('id') id: string, @Body() input: UpdateUserDto) {
    return this.users.update(this.tenant.organizationId, id, input);
  }

  @Delete(':id')
  @RequirePermissions('user.delete')
  @HttpCode(204)
  remove(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.users.remove(this.tenant.organizationId, id, actor.id);
  }
}
