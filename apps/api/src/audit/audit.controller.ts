import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { TenantContext } from '../common/tenant/tenant-context';
import { AuditService } from './audit.service';
import { AuditQueryDto } from './dto/audit-query.dto';

@Controller('audit')
export class AuditController {
  constructor(
    private readonly audit: AuditService,
    private readonly tenant: TenantContext,
  ) {}

  @Get()
  @RequirePermissions('audit.read')
  list(@Query() query: AuditQueryDto) {
    return this.audit.list(this.tenant.organizationId, query);
  }

  @Get(':id')
  @RequirePermissions('audit.read')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.audit.get(this.tenant.organizationId, id);
  }
}
