import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ORDER_CLOCK, OrderClockCron } from './cron/order-clock.cron.js';
import { OrdersModule } from './orders.module.js';

/** Background jobs of this module. Only the worker container loads it. */
@Module({ imports: [OrdersModule, BullModule.registerQueue({ name: ORDER_CLOCK })], providers: [OrderClockCron] })
export class OrdersWorkerModule {}
