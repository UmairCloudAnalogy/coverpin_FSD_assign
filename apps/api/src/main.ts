import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import type { AppConfig } from './config/app.config';
import { configureApp, setupSwagger } from './bootstrap';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService).get<AppConfig>('app')!;
  app.enableCors({ origin: config.corsOrigins });
  app.enableShutdownHooks();
  configureApp(app);
  setupSwagger(app);
  await app.listen(config.port);
  Logger.log(
    `API listening on http://localhost:${config.port}/api/v1 (docs: /api/docs, business tz: ${config.businessTimeZone})`,
    'Bootstrap',
  );
}

void bootstrap();
