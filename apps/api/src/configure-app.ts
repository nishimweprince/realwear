import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { Express } from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';

export function configureApp(
  app: INestApplication,
  options = { swagger: true },
) {
  const config = app.get(ConfigService);
  const express = app.getHttpAdapter().getInstance() as Express;
  app.useLogger(app.get(Logger));
  express.use(helmet());
  express.use(cookieParser());
  app.enableCors({
    origin: config.getOrThrow<string>('WEB_ORIGIN'),
    credentials: true,
  });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new ApiExceptionFilter());
  if (options.swagger) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Virtual Consultation Platform API')
      .setDescription(
        'Administrative control plane, consultation media, and Phase 3 device gateway',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup(
      'api/docs',
      app,
      SwaggerModule.createDocument(app, swaggerConfig),
    );
  }
  app.enableShutdownHooks();
  return app;
}
