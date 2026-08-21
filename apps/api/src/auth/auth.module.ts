import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import {
  Organization,
  PasswordResetToken,
  RefreshSession,
  User,
  UserInvitation,
} from '../database/entities';
import { EmailModule } from '../email/email.module';
import { AuthManagementService } from './auth-management.service';
import { AuthController } from './auth.controller';
import { AuthIdentityRateLimiter } from './auth-identity-rate-limiter';
import { AuthService } from './auth.service';
import { AuthTokenService } from './auth-token.service';
import { JwtStrategy } from './jwt.strategy';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      Organization,
      RefreshSession,
      UserInvitation,
      PasswordResetToken,
    ]),
    PassportModule,
    JwtModule.register({}),
    AuditModule,
    EmailModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthManagementService,
    AuthIdentityRateLimiter,
    AuthTokenService,
    JwtStrategy,
  ],
  exports: [AuthService, AuthTokenService],
})
export class AuthModule {}
