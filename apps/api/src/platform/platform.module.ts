import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  PlatformAuditLog,
  PlatformInvitation,
  PlatformMfaChallenge,
  PlatformMfaRecoveryCode,
  PlatformPermission,
  PlatformRefreshSession,
  PlatformRole,
  PlatformUser,
  Organization,
  User,
  Role,
  Permission,
  UserInvitation,
  RefreshSession,
  Device,
  DeviceCredential,
  DeviceSession,
  Conversation,
  Message,
} from '../database/entities';
import { DeviceGatewayModule } from '../device-gateway/device-gateway.module';
import { EmailModule } from '../email/email.module';
import { AssetsModule } from '../assets/assets.module';
import { MediaModule } from '../media/media.module';
import { PlatformAuditService } from './platform-audit.service';
import { PlatformAuditController } from './platform-audit.controller';
import { PlatformAuthController } from './platform-auth.controller';
import { PlatformAuthRateLimiter } from './platform-auth-rate-limiter';
import { PlatformAuthService } from './platform-auth.service';
import { PlatformJwtStrategy } from './platform-jwt.strategy';
import { PlatformMfaService } from './platform-mfa.service';
import { PlatformTokenService } from './platform-token.service';
import { PlatformTenantsController } from './platform-tenants.controller';
import { PlatformTenantsService } from './platform-tenants.service';
import { PlatformUsersController } from './platform-users.controller';
import { PlatformUsersService } from './platform-users.service';
import { PlatformPurgeService } from './platform-purge.service';
import { Call, CallAsset, RecordingJob } from '../database/entities';
import { PlatformOperationsController } from './platform-operations.controller';
import { PlatformOperationsService } from './platform-operations.service';
import { AuthModule } from '../auth/auth.module';
import { MessagingModule } from '../messaging/messaging.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PlatformUser,
      PlatformRole,
      PlatformPermission,
      PlatformRefreshSession,
      PlatformInvitation,
      PlatformMfaChallenge,
      PlatformMfaRecoveryCode,
      PlatformAuditLog,
      Organization,
      User,
      Role,
      Permission,
      UserInvitation,
      RefreshSession,
      Device,
      DeviceCredential,
      DeviceSession,
      Call,
      CallAsset,
      RecordingJob,
      Conversation,
      Message,
    ]),
    PassportModule,
    JwtModule.register({}),
    AuthModule,
    EmailModule,
    DeviceGatewayModule,
    AssetsModule,
    MediaModule,
    MessagingModule,
  ],
  controllers: [
    PlatformAuthController,
    PlatformTenantsController,
    PlatformUsersController,
    PlatformAuditController,
    PlatformOperationsController,
  ],
  providers: [
    PlatformAuthService,
    PlatformAuthRateLimiter,
    PlatformTokenService,
    PlatformMfaService,
    PlatformAuditService,
    PlatformJwtStrategy,
    PlatformTenantsService,
    PlatformUsersService,
    PlatformPurgeService,
    PlatformOperationsService,
  ],
  exports: [
    PlatformAuditService,
    PlatformTokenService,
    PlatformUsersService,
    PlatformTenantsService,
    PlatformPurgeService,
  ],
})
export class PlatformModule {}
