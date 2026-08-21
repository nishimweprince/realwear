import { Body, Controller, Post } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { CurrentDevice, DeviceEndpoint } from './device-auth.decorator';
import { DeviceAuthService } from './device-auth.service';
import type { AuthenticatedDevice } from './device-auth.types';
import { DeviceTokenDto, PairDeviceDto } from './dto/device-auth.dto';

@Controller('device-auth')
export class DeviceAuthController {
  constructor(private readonly auth: DeviceAuthService) {}

  @Post('pair')
  @Public()
  pair(@Body() input: PairDeviceDto) {
    return this.auth.pair(input);
  }

  @Post('token')
  @Public()
  token(@Body() input: DeviceTokenDto) {
    return this.auth.exchangeCredential(input.deviceId, input.credential);
  }

  @Post('rotate')
  @DeviceEndpoint()
  rotate(@CurrentDevice() device: AuthenticatedDevice) {
    return this.auth.rotate(device);
  }
}
