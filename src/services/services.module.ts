import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { env } from '../config/env.js';
import { SnakeNaming } from './database/snake-naming.js';
import { TransactionService } from './database/transaction.service.js';
import { MailService } from './mail/mail.service.js';
import { PayHereService } from './payhere/payhere.service.js';
import { RateLimitService } from './redis/rate-limit.service.js';
import { RedisService } from './redis/redis.service.js';
import { SmsService } from './sms/sms.service.js';
import { StorageService } from './storage/storage.service.js';

const shared = [TransactionService, RedisService, RateLimitService, StorageService, MailService, SmsService, PayHereService];

/** Tools that every module can use. No business rules here. */
@Global()
@Module({
  imports: [
    TypeOrmModule.forRoot({ type: 'postgres', url: env.DATABASE_URL, autoLoadEntities: true, synchronize: false, namingStrategy: new SnakeNaming() }),
    BullModule.forRoot({ connection: { url: env.REDIS_URL }, prefix: `apepola-${env.NODE_ENV}` }),
  ],
  providers: shared,
  exports: shared,
})
export class ServicesModule {}
