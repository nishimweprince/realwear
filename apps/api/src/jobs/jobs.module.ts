import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AssetsModule } from '../assets/assets.module';
import { AuditModule } from '../audit/audit.module';
import { Call, CallAsset, RecordingJob } from '../database/entities';
import { MediaModule } from '../media/media.module';
import { JobsService } from './jobs.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([RecordingJob, CallAsset, Call]),
    AssetsModule,
    AuditModule,
    MediaModule,
  ],
  providers: [JobsService],
  exports: [JobsService],
})
export class JobsModule {}
