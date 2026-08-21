import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import { AssetsModule } from '../assets/assets.module';
import {
  Call,
  CallAsset,
  CallInvitation,
  CallInvitee,
  CallParticipant,
  MediaWebhookEvent,
  RecordingJob,
  ControlGrant,
  Device,
  Contact,
  ContactGroup,
  DeviceCredential,
} from '../database/entities';
import { DeviceGatewayModule } from '../device-gateway/device-gateway.module';
import { DeviceCallsController } from '../device-gateway/device-calls.controller';
import { DeviceControlController } from '../device-gateway/device-control.controller';
import { ControlGrantsController } from './control-grants.controller';
import { ControlGrantsService } from './control-grants.service';
import { MediaModule } from '../media/media.module';
import { MediaWebhookController } from '../media/media-webhook.controller';
import { CallStateMachine } from './call-state-machine';
import { CallsController } from './calls.controller';
import { CallsService } from './calls.service';
import { ConsultationTargetsModule } from './consultation-targets.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Call,
      CallParticipant,
      CallAsset,
      CallInvitation,
      CallInvitee,
      MediaWebhookEvent,
      RecordingJob,
      ControlGrant,
      Device,
      Contact,
      ContactGroup,
      DeviceCredential,
    ]),
    AuditModule,
    AssetsModule,
    MediaModule,
    DeviceGatewayModule,
    ConsultationTargetsModule,
  ],
  controllers: [
    CallsController,
    MediaWebhookController,
    ControlGrantsController,
    DeviceCallsController,
    DeviceControlController,
  ],
  providers: [CallsService, CallStateMachine, ControlGrantsService],
  exports: [CallsService, ControlGrantsService],
})
export class CallsModule {}
