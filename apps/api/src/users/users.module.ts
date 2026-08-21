import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import {
  EmailDelivery,
  PasswordResetToken,
  RefreshSession,
  Role,
  User,
  UserInvitation,
} from '../database/entities';
import { EmailModule } from '../email/email.module';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      Role,
      UserInvitation,
      PasswordResetToken,
      RefreshSession,
      EmailDelivery,
    ]),
    AuthModule,
    EmailModule,
    AuditModule,
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
