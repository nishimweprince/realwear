import { Body, Controller, Param, Post } from '@nestjs/common';
import { ControlGrantsService } from '../calls/control-grants.service';
import {
  ConfirmControlActionDto,
  GrantControlDto,
} from '../calls/dto/control-grant.dto';
import { CurrentDevice, DeviceEndpoint } from './device-auth.decorator';
import type { AuthenticatedDevice } from './device-auth.types';

@Controller('device/control-grants')
@DeviceEndpoint()
export class DeviceControlController {
  constructor(private readonly controls: ControlGrantsService) {}

  @Post(':id/grant')
  grant(
    @CurrentDevice() device: AuthenticatedDevice,
    @Param('id') id: string,
    @Body() input: GrantControlDto,
  ) {
    return this.controls.grant(device, id, input);
  }

  @Post(':id/revoke')
  revoke(
    @CurrentDevice() device: AuthenticatedDevice,
    @Param('id') id: string,
  ) {
    return this.controls.revokeByDevice(device, id);
  }

  @Post(':id/actions/confirm')
  confirm(
    @CurrentDevice() device: AuthenticatedDevice,
    @Param('id') id: string,
    @Body() input: ConfirmControlActionDto,
  ) {
    return this.controls.confirmAction(device, id, input);
  }
}
