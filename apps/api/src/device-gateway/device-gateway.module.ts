import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import {
  Device,
  DeviceCredential,
  DeviceProvisioningCode,
  DeviceSession,
} from '../database/entities';
import { DeviceAuthController } from './device-auth.controller';
import { DeviceAuthService } from './device-auth.service';
import { DeviceEnrollmentController } from './device-enrollment.controller';
import { DeviceGatewayService } from './device-gateway.service';
import { DeviceJwtStrategy } from './device-jwt.strategy';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Device,
      DeviceCredential,
      DeviceProvisioningCode,
      DeviceSession,
    ]),
    PassportModule,
    JwtModule.register({}),
    AuditModule,
  ],
  controllers: [DeviceAuthController, DeviceEnrollmentController],
  providers: [DeviceAuthService, DeviceGatewayService, DeviceJwtStrategy],
  exports: [DeviceAuthService, DeviceGatewayService],
})
export class DeviceGatewayModule {}
