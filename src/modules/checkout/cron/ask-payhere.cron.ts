import { Queue } from 'bullmq';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { CheckoutService } from '../services/checkout.service.js';

export const ASK_PAYHERE = 'ask-payhere';

/** Every minute: finds lost payment messages, and the real fees. */
@Processor(ASK_PAYHERE)
export class AskPayHereCron extends WorkerHost implements OnApplicationBootstrap {
  constructor(@InjectQueue(ASK_PAYHERE) private readonly timer: Queue, private readonly checkout: CheckoutService) { super(); }
  async onApplicationBootstrap() { await this.timer.upsertJobScheduler('every-minute', { every: 60_000 }, { opts: { removeOnComplete: true, removeOnFail: 100 } }); }
  async process() { await this.checkout.askGateway(); }
}
