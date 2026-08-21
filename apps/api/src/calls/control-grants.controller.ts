import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { TenantContext } from '../common/tenant/tenant-context';
import { ControlGrantsService } from './control-grants.service';
import {
  IssueControlActionDto,
  RequestControlGrantDto,
} from './dto/control-grant.dto';

@Controller('calls/:callId/control-grants')
export class ControlGrantsController {
  constructor(
    private readonly controls: ControlGrantsService,
    private readonly tenant: TenantContext,
  ) {}

  @Get()
  @RequirePermissions('call.view')
  list(@Param('callId') callId: string) {
    return this.controls.list(this.tenant.organizationId, callId);
  }

  @Post()
  @RequirePermissions('call.control')
  request(
    @Param('callId') callId: string,
    @Body() input: RequestControlGrantDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.controls.request(
      this.tenant.organizationId,
      callId,
      user.id,
      input,
    );
  }

  @Post(':grantId/actions')
  @RequirePermissions('call.control')
  action(
    @Param('callId') callId: string,
    @Param('grantId') grantId: string,
    @Body() input: IssueControlActionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.controls.issueAction(
      this.tenant.organizationId,
      callId,
      grantId,
      user.id,
      input,
    );
  }

  @Post(':grantId/revoke')
  @RequirePermissions('call.control')
  revoke(
    @Param('grantId') grantId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.controls.revokeByHolder(
      this.tenant.organizationId,
      grantId,
      user.id,
    );
  }
}
