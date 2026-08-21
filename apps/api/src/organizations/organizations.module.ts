import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Contact,
  Device,
  Organization,
  Permission,
  Role,
  User,
} from '../database/entities';
import { ConsultationTargetsModule } from '../calls/consultation-targets.module';
import { OrganizationsController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';

@Module({
  imports: [
    ConsultationTargetsModule,
    TypeOrmModule.forFeature([
      Organization,
      User,
      Role,
      Permission,
      Contact,
      Device,
    ]),
  ],
  controllers: [OrganizationsController],
  providers: [OrganizationsService],
  exports: [OrganizationsService],
})
export class OrganizationsModule {}
