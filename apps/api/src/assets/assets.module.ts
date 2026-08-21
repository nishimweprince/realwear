import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { AuditModule } from '../audit/audit.module';
import { CallAsset } from '../database/entities';
import { ASSET_PROVIDER } from './asset-provider';
import { AssetsController } from './assets.controller';
import { AssetsService } from './assets.service';
import { CloudinaryAssetProvider } from './cloudinary-asset.provider';
import { FakeAssetProvider } from './fake-asset.provider';

@Module({
  imports: [TypeOrmModule.forFeature([CallAsset]), AuditModule],
  controllers: [AssetsController],
  providers: [
    AssetsService,
    CloudinaryAssetProvider,
    FakeAssetProvider,
    {
      provide: ASSET_PROVIDER,
      inject: [ConfigService, CloudinaryAssetProvider, FakeAssetProvider],
      useFactory: (
        config: ConfigService,
        cloudinary: CloudinaryAssetProvider,
        fake: FakeAssetProvider,
      ) =>
        config.get('ASSET_PROVIDER', 'cloudinary') === 'fake'
          ? fake
          : cloudinary,
    },
  ],
  exports: [ASSET_PROVIDER, AssetsService],
})
export class AssetsModule {}
