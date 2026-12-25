import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { B2bModule } from '../b2b/b2b.module.js';
import { ChatModule } from '../chat/chat.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { WholesaleOrdersController } from './controllers/wholesale-orders.controllers.js';
import { BusinessReview, WholesaleOrder, WholesaleOrderEvent } from './models/wholesale-orders.models.js';
import { WholesaleOrdersRepository } from './repository/wholesale-orders.repository.js';
import { BusinessReviewsService } from './services/business-reviews.service.js';
import { WholesaleOrdersService } from './services/wholesale-orders.service.js';

@Module({ imports: [TypeOrmModule.forFeature([WholesaleOrder, WholesaleOrderEvent, BusinessReview]), B2bModule, ChatModule, NotificationsModule], controllers: [WholesaleOrdersController], providers: [WholesaleOrdersRepository, WholesaleOrdersService, BusinessReviewsService], exports: [WholesaleOrdersService, BusinessReviewsService] })
export class WholesaleOrdersModule {}
