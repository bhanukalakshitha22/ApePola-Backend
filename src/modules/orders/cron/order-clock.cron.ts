import { Queue } from 'bullmq';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { OrderClockService } from '../services/order-clock.service.js';

export const ORDER_CLOCK = 'order-clock';

/** Every minute: unpaid orders, orders without an answer, and finished return periods. */
@Processor(ORDER_CLOCK)
export class OrderClockCron extends WorkerHost implements OnApplicationBootstrap {
  constructor(@InjectQueue(ORDER_CLOCK) private readonly timer: Queue, private readonly clock: OrderClockService) { super(); }
  async onApplicationBootstrap() { await this.timer.upsertJobScheduler('every-minute', { every: 60_000 }, { opts: { removeOnComplete: true, removeOnFail: 100 } }); }
  async process() { await this.clock.run(); }
}
