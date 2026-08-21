import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EmailDelivery } from '../database/entities';
import { EMAIL_PROVIDER } from './email-provider';
import { EmailService } from './email.service';
import { FakeEmailProvider } from './fake-email.provider';
import { ResendEmailProvider } from './resend-email.provider';

@Module({
  imports: [TypeOrmModule.forFeature([EmailDelivery])],
  providers: [
    FakeEmailProvider,
    {
      provide: EMAIL_PROVIDER,
      inject: [ConfigService, FakeEmailProvider],
      useFactory: (config: ConfigService, fake: FakeEmailProvider) =>
        config.get<string>('EMAIL_PROVIDER', 'fake') === 'resend'
          ? new ResendEmailProvider(config)
          : fake,
    },
    EmailService,
  ],
  exports: [EmailService, EMAIL_PROVIDER, FakeEmailProvider],
})
export class EmailModule {}
