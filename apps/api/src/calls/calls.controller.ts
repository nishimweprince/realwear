import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { PageQueryDto } from '../common/dto/page-query.dto';
import { TenantContext } from '../common/tenant/tenant-context';
import { CallsService } from './calls.service';

@Controller('calls')
@RequirePermissions('call.view')
export class CallsController {
  constructor(
    private readonly calls: CallsService,
    private readonly tenant: TenantContext,
  ) {}

  @Get()
  list(@Query() query: PageQueryDto) {
    return this.calls.list(this.tenant.organizationId, query);
  }

  @Get(':id')
  get(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.calls.get(this.tenant.organizationId, id, {
      id: user.id,
      ip: request.ip,
      userAgent: request.get('user-agent'),
    });
  }

  @Get(':id/participants')
  participants(@Param('id') id: string) {
    return this.calls.listParticipants(this.tenant.organizationId, id);
  }

  @Get(':id/assets')
  assets(@Param('id') id: string) {
    return this.calls.listAssets(this.tenant.organizationId, id);
  }
}
