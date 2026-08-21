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
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { PageQueryDto } from '../common/dto/page-query.dto';
import { TenantContext } from '../common/tenant/tenant-context';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { DeviceAuthService } from '../device-gateway/device-auth.service';
import { IssueProvisioningCodeDto } from '../device-gateway/dto/device-auth.dto';
import { DevicesService } from './devices.service';
import { CreateDeviceDto, UpdateDeviceDto } from './dto/device.dto';

@Controller('devices')
export class DevicesController {
  constructor(
    private readonly devices: DevicesService,
    private readonly tenant: TenantContext,
    private readonly deviceAuth: DeviceAuthService,
  ) {}

  @Get()
  @RequirePermissions('device.read')
  list(@Query() query: PageQueryDto) {
    return this.devices.list(this.tenant.organizationId, query);
  }

  @Post()
  @RequirePermissions('device.create')
  create(@Body() input: CreateDeviceDto) {
    return this.devices.create(this.tenant.organizationId, input);
  }

  @Get(':id')
  @RequirePermissions('device.read')
  get(@Param('id') id: string) {
    return this.devices.get(this.tenant.organizationId, id);
  }

  @Patch(':id')
  @RequirePermissions('device.update')
  update(@Param('id') id: string, @Body() input: UpdateDeviceDto) {
    return this.devices.update(this.tenant.organizationId, id, input);
  }

  @Post(':id/provisioning-codes')
  @RequirePermissions('device.provision')
  issueProvisioningCode(
    @Param('id') id: string,
    @Body() input: IssueProvisioningCodeDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.deviceAuth.issueEnrollment(
      this.tenant.organizationId,
      id,
      user.id,
      input,
    );
  }

  @Delete(':id/provisioning-codes/current')
  @RequirePermissions('device.provision')
  @HttpCode(204)
  revokeProvisioningCode(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.deviceAuth.revokeCode(this.tenant.organizationId, id, user.id);
  }

  @Post(':id/unpair')
  @RequirePermissions('device.revoke')
  @HttpCode(204)
  unpair(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.deviceAuth.unpair(this.tenant.organizationId, id, user.id);
  }

  @Delete(':id')
  @RequirePermissions('device.delete')
  @HttpCode(204)
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.deviceAuth.unpair(this.tenant.organizationId, id, user.id);
    return this.devices.remove(this.tenant.organizationId, id);
  }
}
