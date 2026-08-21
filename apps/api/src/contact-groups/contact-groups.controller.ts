import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { PageQueryDto } from '../common/dto/page-query.dto';
import { TenantContext } from '../common/tenant/tenant-context';
import { ContactGroupsService } from './contact-groups.service';
import {
  CreateContactGroupDto,
  SetContactGroupMembersDto,
  UpdateContactGroupDto,
} from './dto/contact-group.dto';

@Controller('contact-groups')
export class ContactGroupsController {
  constructor(
    private readonly groups: ContactGroupsService,
    private readonly tenant: TenantContext,
  ) {}

  @Get()
  @RequirePermissions('contactGroup.read')
  list(@Query() query: PageQueryDto) {
    return this.groups.list(this.tenant.organizationId, query);
  }

  @Post()
  @RequirePermissions('contactGroup.create')
  create(@Body() input: CreateContactGroupDto) {
    return this.groups.create(this.tenant.organizationId, input);
  }

  @Get(':id')
  @RequirePermissions('contactGroup.read')
  get(@Param('id') id: string) {
    return this.groups.get(this.tenant.organizationId, id);
  }

  @Patch(':id')
  @RequirePermissions('contactGroup.update')
  update(@Param('id') id: string, @Body() input: UpdateContactGroupDto) {
    return this.groups.update(this.tenant.organizationId, id, input);
  }

  @Put(':id/members')
  @RequirePermissions('contactGroup.update')
  setMembers(
    @Param('id') id: string,
    @Body() input: SetContactGroupMembersDto,
  ) {
    return this.groups.setMembers(this.tenant.organizationId, id, input);
  }

  @Delete(':id')
  @RequirePermissions('contactGroup.delete')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.groups.remove(this.tenant.organizationId, id);
  }
}
