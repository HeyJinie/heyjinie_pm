import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { EnvValidationError, loadDotEnv, parseEnv } from './config/env';

async function main(): Promise<void> {
  loadDotEnv();
  try {
    parseEnv(process.env); // Fail before any module starts if configuration is invalid.
  } catch (error) {
    if (error instanceof EnvValidationError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  const config = configureApp(app);
  await app.listen(config.API_PORT);
  app.get(Logger).log(`API listening on http://localhost:${config.API_PORT}/api/v1`, 'Bootstrap');
}

void main();
