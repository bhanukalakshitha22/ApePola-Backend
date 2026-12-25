import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AuthModule } from './auth.module.js';
import { CLEANUP, CleanupCron } from './cron/cleanup.cron.js';

/** Background jobs of this module. Only the worker container loads it. */
@Module({ imports: [AuthModule, BullModule.registerQueue({ name: CLEANUP })], providers: [CleanupCron] })
export class AuthWorkerModule {}
