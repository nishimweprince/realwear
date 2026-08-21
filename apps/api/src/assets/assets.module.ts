import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import { CallAsset } from '../database/entities';
import { ASSET_PROVIDER } from './asset-provider';
import { AssetsController } from './assets.controller';
import { AssetsService } from './assets.service';
import { CloudinaryAssetProvider } from './cloudinary-asset.provider';

@Module({
  imports: [TypeOrmModule.forFeature([CallAsset]), AuditModule],
  controllers: [AssetsController],
  providers: [
    AssetsService,
    CloudinaryAssetProvider,
    { provide: ASSET_PROVIDER, useExisting: CloudinaryAssetProvider },
  ],
  exports: [ASSET_PROVIDER, AssetsService],
})
export class AssetsModule {}
