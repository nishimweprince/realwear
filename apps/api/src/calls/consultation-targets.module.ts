import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Contact,
  ContactGroup,
  Device,
  DeviceCredential,
  User,
} from '../database/entities';
import { ConsultationTargetService } from './consultation-target.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      Contact,
      ContactGroup,
      Device,
      DeviceCredential,
    ]),
  ],
  providers: [ConsultationTargetService],
  exports: [ConsultationTargetService],
})
export class ConsultationTargetsModule {}
