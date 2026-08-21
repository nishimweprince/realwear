import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { DeviceAuthService } from './device-auth.service';
import {
  ClaimEnrollmentDto,
  ResolveEnrollmentDto,
} from './dto/device-auth.dto';

/**
 * Public because the enrollment token is itself the credential — the same
 * posture as POST /device-auth/pair, which authenticates on the spoken code.
 *
 * Resolve is a POST despite being a read: the token travels in the body so it
 * never reaches request logs, proxy access logs, or a Referer header.
 */
@Controller('device-enrollment')
export class DeviceEnrollmentController {
  constructor(private readonly auth: DeviceAuthService) {}

  @Post('invitations/resolve')
  @Public()
  @HttpCode(200)
  resolve(@Body() input: ResolveEnrollmentDto) {
    return this.auth.resolveInvitation(input.token);
  }

  @Post('invitations/claim')
  @Public()
  claim(@Body() input: ClaimEnrollmentDto) {
    return this.auth.claimInvitation(input.token, input);
  }
}
