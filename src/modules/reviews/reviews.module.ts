import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { ProductsModule } from '../products/products.module.js';
import { SellersModule } from '../sellers/sellers.module.js';
import { StoresModule } from '../stores/stores.module.js';
import { UsersModule } from '../users/users.module.js';
import { WholesaleOrdersModule } from '../wholesale-orders/wholesale-orders.module.js';
import { AdminReviewsController, PublicReviewsController, ReviewsController } from './controllers/reviews.controllers.js';
import { ProductReview, ReviewReport } from './models/reviews.models.js';
import { ReviewsRepository } from './repository/reviews.repository.js';
import { ModerationService } from './services/moderation.service.js';
import { ReviewsService } from './services/reviews.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([ProductReview, ReviewReport]), OrdersModule, ProductsModule, StoresModule, SellersModule, UsersModule, WholesaleOrdersModule, NotificationsModule, AuditLogsModule],
  controllers: [ReviewsController, AdminReviewsController, PublicReviewsController],
  providers: [ReviewsRepository, ReviewsService, ModerationService],
})
export class ReviewsModule {}
