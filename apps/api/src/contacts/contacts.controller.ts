import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { PageQueryDto } from '../common/dto/page-query.dto';
import { TenantContext } from '../common/tenant/tenant-context';
import { ContactsService } from './contacts.service';
import { CreateContactDto, UpdateContactDto } from './dto/contact.dto';

@Controller('contacts')
export class ContactsController {
  constructor(
    private readonly contacts: ContactsService,
    private readonly tenant: TenantContext,
  ) {}

  @Get()
  @RequirePermissions('contact.read')
  list(@Query() query: PageQueryDto) {
    return this.contacts.list(this.tenant.organizationId, query);
  }

  @Post()
  @RequirePermissions('contact.create')
  create(@Body() input: CreateContactDto) {
    return this.contacts.create(this.tenant.organizationId, input);
  }

  @Get(':id')
  @RequirePermissions('contact.read')
  get(@Param('id') id: string) {
    return this.contacts.get(this.tenant.organizationId, id);
  }

  @Patch(':id')
  @RequirePermissions('contact.update')
  update(@Param('id') id: string, @Body() input: UpdateContactDto) {
    return this.contacts.update(this.tenant.organizationId, id, input);
  }

  @Delete(':id')
  @RequirePermissions('contact.delete')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.contacts.remove(this.tenant.organizationId, id);
  }
}
