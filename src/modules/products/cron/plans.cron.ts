import { Queue } from 'bullmq';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { PlanEndsService } from '../services/plan-ends.service.js';

export const PLANS = 'plans';

/** Every 10 minutes: reminds sellers before the Business plan ends, and moves shops back to Standard. */
@Processor(PLANS)
export class PlansCron extends WorkerHost implements OnApplicationBootstrap {
  constructor(@InjectQueue(PLANS) private readonly timer: Queue, private readonly plans: PlanEndsService) { super(); }
  async onApplicationBootstrap() { await this.timer.upsertJobScheduler('every-10-minutes', { every: 600_000 }, { opts: { removeOnComplete: true, removeOnFail: 100 } }); }
  async process() { await this.plans.run(); }
}
