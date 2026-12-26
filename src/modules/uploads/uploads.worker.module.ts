import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { OLD_UPLOADS, OldUploadsCron } from './cron/old-uploads.cron.js';

/** Background jobs of this module. Only the worker container loads it. */
@Module({ imports: [BullModule.registerQueue({ name: OLD_UPLOADS })], providers: [OldUploadsCron] })
export class UploadsWorkerModule {}
