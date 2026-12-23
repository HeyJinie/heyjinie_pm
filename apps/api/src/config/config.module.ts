import { Global, Module } from '@nestjs/common';
import { parseEnv, type AppEnv } from './env';

export const APP_CONFIG = Symbol('APP_CONFIG');
export type AppConfig = AppEnv;

@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: (): AppConfig => parseEnv(process.env) }],
  exports: [APP_CONFIG],
})
export class AppConfigModule {}
