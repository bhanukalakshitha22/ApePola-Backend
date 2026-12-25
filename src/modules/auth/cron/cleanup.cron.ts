import { Queue } from 'bullmq';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { CodesRepository } from '../repository/codes.repository.js';
import { SessionsRepository } from '../repository/sessions.repository.js';

export const CLEANUP = 'auth-cleanup';

/** Every night at 3:00 Sri Lankan time: deletes old codes and ended logins. */
@Processor(CLEANUP)
export class CleanupCron extends WorkerHost implements OnApplicationBootstrap {
  constructor(@InjectQueue(CLEANUP) private readonly timer: Queue, private readonly codes: CodesRepository, private readonly sessions: SessionsRepository) { super(); }
  async onApplicationBootstrap() { await this.timer.upsertJobScheduler('every-night', { pattern: '0 3 * * *', tz: 'Asia/Colombo' }, { opts: { removeOnComplete: true, removeOnFail: 100 } }); }
  async process() { await this.codes.deleteOld(); await this.sessions.deleteOld(); }
}
