import { Queue } from 'bullmq';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { ReturnSupportService } from '../services/return-support.service.js';

export const RETURN_CLOCK = 'return-clock';

/** Every 5 minutes: returns without an answer go to support. */
@Processor(RETURN_CLOCK)
export class ReturnClockCron extends WorkerHost implements OnApplicationBootstrap {
  constructor(@InjectQueue(RETURN_CLOCK) private readonly timer: Queue, private readonly support: ReturnSupportService) { super(); }
  async onApplicationBootstrap() { await this.timer.upsertJobScheduler('every-5-minutes', { every: 300_000 }, { opts: { removeOnComplete: true, removeOnFail: 100 } }); }
  async process() { await this.support.run(); }
}
