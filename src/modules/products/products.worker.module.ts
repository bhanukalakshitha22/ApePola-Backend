import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { UNUSED_PHOTOS, UnusedPhotosCron } from './cron/unused-photos.cron.js';
import { PLANS, PlansCron } from './cron/plans.cron.js';
import { ProductsModule } from './products.module.js';

/** Background jobs of this module. Only the worker container loads it. */
@Module({ imports: [ProductsModule, BullModule.registerQueue({ name: UNUSED_PHOTOS }, { name: PLANS })], providers: [UnusedPhotosCron, PlansCron] })
export class ProductsWorkerModule {}
