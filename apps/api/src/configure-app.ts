import {
  ValidationPipe,
  type INestApplication,
  type RawBodyRequest,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { raw, type Express, type Request } from 'express';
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
  // LiveKit posts webhooks as `application/webhook+json`, which Nest's
  // default JSON parser (mounted globally with rawBody:true) does not
  // recognize, so it never populates req.rawBody for them and every real
  // webhook was rejected. Capture the raw body ourselves for any content
  // type on this one route; skip if the default parser already handled it
  // (e.g. plain application/json in tests).
  express.use(
    '/api/v1/media/webhooks',
    (req: RawBodyRequest<Request>, res, next) => {
      if (req.rawBody) return next();
      raw({ type: () => true, limit: '2mb' })(req, res, () => {
        req.rawBody = Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(String(req.body ?? ''));
        next();
      });
    },
  );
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
        'Administrative control plane, consultation media, device gateway, persistent messaging, and operational insights',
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
