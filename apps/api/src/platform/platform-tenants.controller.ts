import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  CreatePlatformTenantDto,
  DeletePlatformTenantDto,
  PlatformTenantQueryDto,
  UpdatePlatformTenantDto,
} from './dto/platform-tenant.dto';
import {
  CurrentPlatformUser,
  PlatformEndpoint,
} from './platform-auth.decorator';
import type { AuthenticatedPlatformUser } from './platform-auth.types';
import { RequirePlatformPermissions } from './platform-permissions.decorator';
import { PlatformTenantsService } from './platform-tenants.service';

@Controller('platform/tenants')
@PlatformEndpoint()
export class PlatformTenantsController {
  constructor(private readonly tenants: PlatformTenantsService) {}

  @Get()
  @RequirePlatformPermissions('tenant.read')
  list(@Query() query: PlatformTenantQueryDto) {
    return this.tenants.list(query);
  }

  @Post()
  @RequirePlatformPermissions('tenant.create')
  create(
    @Body() input: CreatePlatformTenantDto,
    @CurrentPlatformUser() actor: AuthenticatedPlatformUser,
  ) {
    return this.tenants.create(input, actor);
  }

  @Get(':id')
  @RequirePlatformPermissions('tenant.read')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenants.get(id);
  }

  @Patch(':id')
  @RequirePlatformPermissions('tenant.update')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdatePlatformTenantDto,
    @CurrentPlatformUser() actor: AuthenticatedPlatformUser,
  ) {
    return this.tenants.update(id, input, actor);
  }

  @Post(':id/suspend')
  @RequirePlatformPermissions('tenant.suspend')
  suspend(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPlatformUser() actor: AuthenticatedPlatformUser,
  ) {
    return this.tenants.suspend(id, actor);
  }

  @Post(':id/reactivate')
  @RequirePlatformPermissions('tenant.reactivate')
  reactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPlatformUser() actor: AuthenticatedPlatformUser,
  ) {
    return this.tenants.reactivate(id, actor);
  }

  @Delete(':id')
  @RequirePlatformPermissions('tenant.delete')
  scheduleDeletion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: DeletePlatformTenantDto,
    @CurrentPlatformUser() actor: AuthenticatedPlatformUser,
  ) {
    return this.tenants.scheduleDeletion(id, input, actor);
  }
}
