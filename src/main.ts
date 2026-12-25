import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { env, isProduction } from './config/env.js';
import { setup } from './setup.js';

const app = setup(await NestFactory.create<NestExpressApplication>(AppModule));
if (!isProduction) {
  const config = new DocumentBuilder().setTitle('ApePola API').addBearerAuth().addSecurityRequirements('bearer').build();
  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, config));
}
await app.listen(env.PORT);
