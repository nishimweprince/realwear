import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import { AssetsModule } from '../assets/assets.module';
import {
  Call,
  CallAsset,
  CallInvitation,
  CallParticipant,
  MediaWebhookEvent,
  RecordingJob,
} from '../database/entities';
import { MediaModule } from '../media/media.module';
import { MediaWebhookController } from '../media/media-webhook.controller';
import { CallStateMachine } from './call-state-machine';
import { CallsController } from './calls.controller';
import { CallsService } from './calls.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Call,
      CallParticipant,
      CallAsset,
      CallInvitation,
      MediaWebhookEvent,
      RecordingJob,
    ]),
    AuditModule,
    AssetsModule,
    MediaModule,
  ],
  controllers: [CallsController, MediaWebhookController],
  providers: [CallsService, CallStateMachine],
  exports: [CallsService],
})
export class CallsModule {}
