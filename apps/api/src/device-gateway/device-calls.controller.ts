import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CallsService } from '../calls/calls.service';
import {
  DeviceCreateCallDto,
  RespondInvitationDto,
} from '../calls/dto/call.dto';
import { CurrentDevice, DeviceEndpoint } from './device-auth.decorator';
import type { AuthenticatedDevice } from './device-auth.types';

@Controller('device/calls')
@DeviceEndpoint()
export class DeviceCallsController {
  constructor(private readonly calls: CallsService) {}

  @Post()
  create(
    @CurrentDevice() device: AuthenticatedDevice,
    @Body() input: DeviceCreateCallDto,
  ) {
    return this.calls.createFromDevice(device, input);
  }

  @Get('invitations')
  invitations(@CurrentDevice() device: AuthenticatedDevice) {
    return this.calls.listDeviceInvitations(device);
  }

  @Post(':id/invitations/respond')
  respond(
    @CurrentDevice() device: AuthenticatedDevice,
    @Param('id') id: string,
    @Body() input: RespondInvitationDto,
  ) {
    return this.calls.respondAsDevice(device, id, input.response);
  }

  @Post(':id/join')
  join(@CurrentDevice() device: AuthenticatedDevice, @Param('id') id: string) {
    return this.calls.joinAsDevice(device, id);
  }

  @Post(':id/leave')
  leave(@CurrentDevice() device: AuthenticatedDevice, @Param('id') id: string) {
    return this.calls.leaveAsDevice(device, id);
  }
}
