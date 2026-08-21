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
import { DevicesService } from './devices.service';
import { CreateDeviceDto, UpdateDeviceDto } from './dto/device.dto';

@Controller('devices')
export class DevicesController {
  constructor(
    private readonly devices: DevicesService,
    private readonly tenant: TenantContext,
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

  @Delete(':id')
  @RequirePermissions('device.delete')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.devices.remove(this.tenant.organizationId, id);
  }
}
