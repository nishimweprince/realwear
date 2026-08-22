import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  CreatePlatformRoleDto,
  SetPlatformRolePermissionsDto,
  UpdatePlatformRoleDto,
} from './dto/platform-role.dto';
import {
  CreatePlatformUserDto,
  PlatformUserQueryDto,
  SetPlatformUserRolesDto,
  UpdatePlatformUserDto,
} from './dto/platform-user.dto';
import {
  CurrentPlatformUser,
  PlatformEndpoint,
} from './platform-auth.decorator';
import type { AuthenticatedPlatformUser } from './platform-auth.types';
import { RequirePlatformPermissions } from './platform-permissions.decorator';
import { PlatformUsersService } from './platform-users.service';

@Controller('platform')
@PlatformEndpoint()
export class PlatformUsersController {
  constructor(private readonly users: PlatformUsersService) {}

  @Get('users')
  @RequirePlatformPermissions('platform.user.manage')
  list(@Query() query: PlatformUserQueryDto) {
    return this.users.list(query);
  }

  @Post('users')
  @RequirePlatformPermissions('platform.user.manage')
  create(
    @Body() input: CreatePlatformUserDto,
    @CurrentPlatformUser() actor: AuthenticatedPlatformUser,
  ) {
    return this.users.create(input, actor);
  }

  @Patch('users/:id')
  @RequirePlatformPermissions('platform.user.manage')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdatePlatformUserDto,
    @CurrentPlatformUser() actor: AuthenticatedPlatformUser,
  ) {
    return this.users.update(id, input, actor);
  }

  @Put('users/:id/roles')
  @RequirePlatformPermissions('platform.user.manage')
  setRoles(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: SetPlatformUserRolesDto,
    @CurrentPlatformUser() actor: AuthenticatedPlatformUser,
  ) {
    return this.users.setRoles(id, input, actor);
  }

  @Get('permissions')
  @RequirePlatformPermissions('platform.role.manage')
  permissions() {
    return this.users.listPermissions();
  }

  @Get('roles')
  @RequirePlatformPermissions('platform.user.manage')
  roles() {
    return this.users.listRoles();
  }

  @Post('roles')
  @RequirePlatformPermissions('platform.role.manage')
  createRole(
    @Body() input: CreatePlatformRoleDto,
    @CurrentPlatformUser() actor: AuthenticatedPlatformUser,
  ) {
    return this.users.createRole(input, actor);
  }

  @Patch('roles/:id')
  @RequirePlatformPermissions('platform.role.manage')
  updateRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdatePlatformRoleDto,
    @CurrentPlatformUser() actor: AuthenticatedPlatformUser,
  ) {
    return this.users.updateRole(id, input, actor);
  }

  @Put('roles/:id/permissions')
  @RequirePlatformPermissions('platform.role.manage')
  setRolePermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: SetPlatformRolePermissionsDto,
    @CurrentPlatformUser() actor: AuthenticatedPlatformUser,
  ) {
    return this.users.setRolePermissions(id, input, actor);
  }
}
