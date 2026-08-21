import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FakeMediaProvider } from './fake-media.provider';
import { LiveKitMediaProvider } from './livekit-media.provider';
import { MEDIA_PROVIDER } from './media-provider';

@Module({
  providers: [
    {
      provide: MEDIA_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        config.get<string>('MEDIA_PROVIDER', 'fake') === 'livekit'
          ? new LiveKitMediaProvider(config)
          : new FakeMediaProvider(),
    },
  ],
  exports: [MEDIA_PROVIDER],
})
export class MediaModule {}
