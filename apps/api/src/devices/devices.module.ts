import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Contact, Device } from '../database/entities';
import { DeviceGatewayModule } from '../device-gateway/device-gateway.module';
import { DevicesController } from './devices.controller';
import { DevicesService } from './devices.service';

@Module({
  imports: [TypeOrmModule.forFeature([Device, Contact]), DeviceGatewayModule],
  controllers: [DevicesController],
  providers: [DevicesService],
})
export class DevicesModule {}
