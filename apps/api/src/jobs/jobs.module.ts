import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AssetsModule } from '../assets/assets.module';
import { AuditModule } from '../audit/audit.module';
import {
  Call,
  CallAsset,
  Device,
  DeviceCredential,
  DeviceSession,
  RecordingJob,
} from '../database/entities';
import { CallsModule } from '../calls/calls.module';
import { MediaModule } from '../media/media.module';
import { JobsService } from './jobs.service';
import { PlatformModule } from '../platform/platform.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      RecordingJob,
      CallAsset,
      Call,
      Device,
      DeviceCredential,
      DeviceSession,
    ]),
    AssetsModule,
    AuditModule,
    MediaModule,
    CallsModule,
    PlatformModule,
  ],
  providers: [JobsService],
  exports: [JobsService],
})
export class JobsModule {}
