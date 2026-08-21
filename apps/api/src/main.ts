import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { DeviceGatewayService } from './device-gateway/device-gateway.service';
import type { Server } from 'node:http';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    rawBody: true,
  });
  configureApp(app);
  const config = app.get(ConfigService);
  await app.listen(config.get<number>('PORT', 3000));
  await app.get(DeviceGatewayService).attach(app.getHttpServer() as Server);
}
void bootstrap();
