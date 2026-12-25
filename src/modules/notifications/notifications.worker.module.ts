import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { MessagesProcessor } from './cron/messages.processor.js';
import { RESEND, ResendWaitingCron } from './cron/resend-waiting.cron.js';
import { NotificationsModule } from './notifications.module.js';

/** Background jobs of this module. Only the worker container loads it. */
@Module({ imports: [NotificationsModule, UsersModule, BullModule.registerQueue({ name: RESEND })], providers: [MessagesProcessor, ResendWaitingCron] })
export class NotificationsWorkerModule {}
