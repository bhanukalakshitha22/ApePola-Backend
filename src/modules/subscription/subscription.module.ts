import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { AdminPlansController } from './controllers/admin-plans.controller.js';
import { PlansController } from './controllers/plans.controller.js';
import { Subscription, SubscriptionPlan } from './models/subscription.models.js';
import { SubscriptionsRepository } from './repository/subscriptions.repository.js';
import { SubscriptionService } from './services/subscription.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([SubscriptionPlan, Subscription]), AuditLogsModule],
  controllers: [PlansController, AdminPlansController],
  providers: [SubscriptionsRepository, SubscriptionService],
  exports: [SubscriptionService],
})
export class SubscriptionModule {}
