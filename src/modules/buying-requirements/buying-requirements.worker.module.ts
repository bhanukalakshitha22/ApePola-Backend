import { Module } from '@nestjs/common';
import { BuyingRequirementsModule } from './buying-requirements.module.js';
import { RequirementsCron } from './cron/requirements.cron.js';

/** Background jobs of this module. Only the worker container loads it. */
@Module({ imports: [BuyingRequirementsModule], providers: [RequirementsCron] })
export class BuyingRequirementsWorkerModule {}
