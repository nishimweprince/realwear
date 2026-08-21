import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggerModule } from 'nestjs-pino';
import { AssetsModule } from './assets/assets.module';
import { AuditInterceptor } from './audit/audit.interceptor';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { CallsModule } from './calls/calls.module';
import { CommonModule } from './common/common.module';
import { ContactGroupsModule } from './contact-groups/contact-groups.module';
import { ContactsModule } from './contacts/contacts.module';
import { validateEnvironment } from './config/environment';
import { ENTITIES } from './database/entities';
import { DevicesModule } from './devices/devices.module';
import { DeviceGatewayModule } from './device-gateway/device-gateway.module';
import { DeviceAuthGuard } from './device-gateway/device-auth.guard';
import { HealthModule } from './health/health.module';
import { JobsModule } from './jobs/jobs.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { PermissionsGuard } from './rbac/permissions.guard';
import { RbacModule } from './rbac/rbac.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
      validate: validateEnvironment,
    }),
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
        redact: {
          paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'res.headers.set-cookie',
            'password',
            'temporaryPassword',
            'adminPassword',
            'code',
            'token',
            'setupUrl',
            'credential',
            'accessToken',
            'req.body.code',
            'req.body.token',
            'req.body.credential',
            'res.body.code',
            'res.body.token',
            'res.body.setupUrl',
            'res.body.credential',
            'res.body.accessToken',
          ],
          censor: '[redacted]',
        },
      },
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        url: config.getOrThrow<string>('DATABASE_URL'),
        entities: ENTITIES,
        synchronize: config.get<string>('NODE_ENV') !== 'production',
        logging:
          config.get<string>('NODE_ENV') === 'development' ? ['error'] : false,
      }),
    }),
    CommonModule,
    AuditModule,
    AuthModule,
    OrganizationsModule,
    UsersModule,
    RbacModule,
    ContactsModule,
    ContactGroupsModule,
    DevicesModule,
    DeviceGatewayModule,
    CallsModule,
    AssetsModule,
    JobsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: DeviceAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AppModule {}
