import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { TenantContext } from '../common/tenant/tenant-context';
import { OnboardOrganizationDto } from './dto/onboard-organization.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { OrganizationsService } from './organizations.service';

@Controller('organizations')
export class OrganizationsController {
  constructor(
    private readonly organizations: OrganizationsService,
    private readonly tenant: TenantContext,
  ) {}

  @Post()
  @Public()
  onboard(@Body() input: OnboardOrganizationDto) {
    return this.organizations.onboard(input);
  }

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
