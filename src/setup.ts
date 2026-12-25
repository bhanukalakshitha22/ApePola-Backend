import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { ErrorsFilter } from './common/filters/errors.filter.js';
import { env } from './config/env.js';
import { SocketAdapter } from './services/realtime/socket.adapter.js';

/** The same settings for the real API and the tests. */
export function setup(app: NestExpressApplication) {
  app.setGlobalPrefix('api');
  app.set('trust proxy', env.TRUST_PROXY);
  app.use(helmet(), cookieParser());
  app.enableCors({ origin: env.WEB_URL, credentials: true });
  // Unknown fields are refused, so nobody can send "isActive: true".
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new ErrorsFilter());
  app.useWebSocketAdapter(new SocketAdapter(app));
  app.enableShutdownHooks();
  return app;
}
