import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Contact, ContactGroup } from '../database/entities';
import { ContactGroupsController } from './contact-groups.controller';
import { ContactGroupsService } from './contact-groups.service';

@Module({
  imports: [TypeOrmModule.forFeature([ContactGroup, Contact])],
  controllers: [ContactGroupsController],
  providers: [ContactGroupsService],
})
export class ContactGroupsModule {}
