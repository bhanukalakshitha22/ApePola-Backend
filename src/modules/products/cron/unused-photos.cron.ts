import { Queue } from 'bullmq';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { StorageService } from '../../../services/storage/storage.service.js';
import { ProductsRepository } from '../repository/products.repository.js';

export const UNUSED_PHOTOS = 'unused-photos';

/** Every night at 3:30 Sri Lankan time: deletes photos that were uploaded but never used, or replaced by others. */
@Processor(UNUSED_PHOTOS)
export class UnusedPhotosCron extends WorkerHost implements OnApplicationBootstrap {
  constructor(@InjectQueue(UNUSED_PHOTOS) private readonly timer: Queue, private readonly products: ProductsRepository, private readonly storage: StorageService) { super(); }
  async onApplicationBootstrap() { await this.timer.upsertJobScheduler('every-night', { pattern: '30 3 * * *', tz: 'Asia/Colombo' }, { opts: { removeOnComplete: true, removeOnFail: 100 } }); }
  async process() { for (const key of await this.products.deleteUnusedImages()) await this.storage.remove('public', key); }
}
