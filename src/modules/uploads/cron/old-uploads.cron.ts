import { Queue } from 'bullmq';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { StorageService } from '../../../services/storage/storage.service.js';

export const OLD_UPLOADS = 'old-uploads';

/** Every hour: deletes uploads that are older than a day. The ones that were used have their own copy. */
@Processor(OLD_UPLOADS)
export class OldUploadsCron extends WorkerHost implements OnApplicationBootstrap {
  constructor(@InjectQueue(OLD_UPLOADS) private readonly timer: Queue, private readonly storage: StorageService) { super(); }
  async onApplicationBootstrap() { await this.timer.upsertJobScheduler('every-hour', { pattern: '15 * * * *' }, { opts: { removeOnComplete: true, removeOnFail: 100 } }); }
  async process() { await this.storage.removeOldUploads(new Date(Date.now() - 24 * 3_600_000)); }
}
