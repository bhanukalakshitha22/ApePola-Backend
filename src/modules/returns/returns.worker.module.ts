import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { RETURN_CLOCK, ReturnClockCron } from './cron/return-clock.cron.js';
import { ReturnsModule } from './returns.module.js';

/** Background jobs of this module. Only the worker container loads it. */
@Module({ imports: [ReturnsModule, BullModule.registerQueue({ name: RETURN_CLOCK })], providers: [ReturnClockCron] })
export class ReturnsWorkerModule {}
