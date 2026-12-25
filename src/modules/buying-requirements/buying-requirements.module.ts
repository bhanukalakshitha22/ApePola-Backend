import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { B2bModule } from '../b2b/b2b.module.js';
import { ChatModule } from '../chat/chat.module.js';
import { DeliveryModule } from '../delivery/delivery.module.js';
import { GeoModule } from '../geo/geo.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { TaxonomyModule } from '../taxonomy/taxonomy.module.js';
import { OpportunitiesController, RequirementsController } from './controllers/requirements.controllers.js';
import { BuyingRequirement, RequirementMatch } from './models/requirements.models.js';
import { RequirementsRepository } from './repository/requirements.repository.js';
import { REQUIREMENTS, RequirementQueueService } from './services/requirement-queue.service.js';
import { RequirementsService } from './services/requirements.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([BuyingRequirement, RequirementMatch]), BullModule.registerQueue({ name: REQUIREMENTS }), B2bModule, ChatModule, DeliveryModule, GeoModule, TaxonomyModule, NotificationsModule],
  controllers: [RequirementsController, OpportunitiesController], providers: [RequirementsRepository, RequirementQueueService, RequirementsService], exports: [RequirementsService, RequirementQueueService, BullModule],
})
export class BuyingRequirementsModule {}
