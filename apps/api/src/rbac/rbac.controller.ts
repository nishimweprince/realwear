import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { TenantContext } from '../common/tenant/tenant-context';
import {
  CreateRoleDto,
  SetPermissionsDto,
  SetUserRolesDto,
  UpdateRoleDto,
} from './dto/role.dto';
import { RbacService } from './rbac.service';

@Controller()
export class RbacController {
  constructor(
    private readonly rbac: RbacService,
    private readonly tenant: TenantContext,
  ) {}

  @Get('permissions')
  @RequirePermissions('permission.read')
  permissions() {
    return this.rbac.listPermissions();
  }

  @Get('roles')
  @RequirePermissions('role.read')
  roles() {
    return this.rbac.listRoles(this.tenant.organizationId);
  }

  @Get('roles/:id')
  @RequirePermissions('role.read')
  role(@Param('id') id: string) {
    return this.rbac.getRole(this.tenant.organizationId, id);
  }

  @Post('roles')
  @RequirePermissions('role.create')
  createRole(@Body() input: CreateRoleDto) {
    return this.rbac.createRole(this.tenant.organizationId, input);
  }

  @Patch('roles/:id')
  @RequirePermissions('role.update')
  updateRole(@Param('id') id: string, @Body() input: UpdateRoleDto) {
    return this.rbac.updateRole(this.tenant.organizationId, id, input);
  }

  @Delete('roles/:id')
  @RequirePermissions('role.delete')
  @HttpCode(204)
  removeRole(@Param('id') id: string) {
    return this.rbac.removeRole(this.tenant.organizationId, id);
  }

  @Put('roles/:id/permissions')
  @RequirePermissions('role.update')
  setPermissions(@Param('id') id: string, @Body() input: SetPermissionsDto) {
    return this.rbac.setPermissions(this.tenant.organizationId, id, input);
  }

  @Put('users/:id/roles')
  @RequirePermissions('role.assign')
  setUserRoles(@Param('id') id: string, @Body() input: SetUserRolesDto) {
    return this.rbac.setUserRoles(this.tenant.organizationId, id, input);
  }
}
