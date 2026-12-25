import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { CheckoutModule } from './checkout.module.js';
import { ASK_PAYHERE, AskPayHereCron } from './cron/ask-payhere.cron.js';

/** Background jobs of this module. Only the worker container loads it. */
@Module({ imports: [CheckoutModule, BullModule.registerQueue({ name: ASK_PAYHERE })], providers: [AskPayHereCron] })
export class CheckoutWorkerModule {}
