import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { PlatformAuditQueryDto } from './dto/platform-audit-query.dto';
import { PlatformAuditService } from './platform-audit.service';
import { PlatformEndpoint } from './platform-auth.decorator';
import { RequirePlatformPermissions } from './platform-permissions.decorator';

@Controller('platform/audit')
@PlatformEndpoint()
@RequirePlatformPermissions('platform.audit.read')
export class PlatformAuditController {
  constructor(private readonly audit: PlatformAuditService) {}

  @Get()
  list(@Query() query: PlatformAuditQueryDto) {
    return this.audit.list(query);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.audit.get(id);
  }
}
