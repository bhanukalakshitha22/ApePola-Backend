import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { RELEASE_MONEY, ReleaseMoneyCron } from './cron/release-money.cron.js';
import { SettlementsModule } from './settlements.module.js';

/** Background jobs of this module. Only the worker container loads it. */
@Module({ imports: [SettlementsModule, BullModule.registerQueue({ name: RELEASE_MONEY })], providers: [ReleaseMoneyCron] })
export class SettlementsWorkerModule {}
