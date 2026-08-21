import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import { Call, CallAsset, CallParticipant } from '../database/entities';
import { CallsController } from './calls.controller';
import { CallsService } from './calls.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Call, CallParticipant, CallAsset]),
    AuditModule,
  ],
  controllers: [CallsController],
  providers: [CallsService],
})
export class CallsModule {}
