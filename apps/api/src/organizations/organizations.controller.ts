import { Body, Controller, Get, Patch } from '@nestjs/common';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { TenantContext } from '../common/tenant/tenant-context';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { OrganizationsService } from './organizations.service';

@Controller('organizations')
export class OrganizationsController {
  constructor(
    private readonly organizations: OrganizationsService,
    private readonly tenant: TenantContext,
  ) {}

  @Get('current')
  @RequirePermissions('organization.read')
  current() {
    return this.organizations.current(this.tenant.organizationId);
  }

  @Patch('current')
  @RequirePermissions('organization.update')
  update(@Body() input: UpdateOrganizationDto) {
    return this.organizations.update(this.tenant.organizationId, input);
  }

  @Get('current/readiness')
  @RequirePermissions('organization.read')
  readiness() {
    return this.organizations.readiness(this.tenant.organizationId);
  }
}
