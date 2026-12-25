import { Queue } from 'bullmq';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { LedgerService } from '../services/ledger.service.js';

export const RELEASE_MONEY = 'release-money';

/** Every minute: makes seller money available when its return period is over and the fee is known. */
@Processor(RELEASE_MONEY)
export class ReleaseMoneyCron extends WorkerHost implements OnApplicationBootstrap {
  constructor(@InjectQueue(RELEASE_MONEY) private readonly timer: Queue, private readonly ledger: LedgerService) { super(); }
  async onApplicationBootstrap() { await this.timer.upsertJobScheduler('every-minute', { every: 60_000 }, { opts: { removeOnComplete: true, removeOnFail: 100 } }); }
  async process() { await this.ledger.releaseAll(); }
}
