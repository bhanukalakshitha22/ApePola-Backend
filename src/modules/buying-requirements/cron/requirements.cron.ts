import { Queue } from 'bullmq';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { REQUIREMENTS } from '../services/requirement-queue.service.js';
import { RequirementsService } from '../services/requirements.service.js';

/** Finds suppliers for new requirements: at once, and every minute for any that were missed. */
@Processor(REQUIREMENTS)
export class RequirementsCron extends WorkerHost implements OnApplicationBootstrap {
  constructor(@InjectQueue(REQUIREMENTS) private readonly timer: Queue, private readonly requirements: RequirementsService) { super(); }
  async onApplicationBootstrap() { await this.timer.upsertJobScheduler('every-minute', { every: 60_000 }, { opts: { removeOnComplete: true, removeOnFail: 100 } }); }
  async process() { await this.requirements.matchNew(); }
}
