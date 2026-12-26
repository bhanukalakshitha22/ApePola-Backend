import { Module } from '@nestjs/common';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { SellersModule } from '../sellers/sellers.module.js';
import { SubscriptionModule } from '../subscription/subscription.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminRefundsController, AdminSlipsController, CheckoutController } from './controllers/checkout.controllers.js';
import { CheckoutService } from './services/checkout.service.js';
import { RefundListService } from './services/refund-list.service.js';
import { SlipsService } from './services/slips.service.js';

/** Brings orders, plans and payments together. It has no tables of its own. */
@Module({ imports: [OrdersModule, PaymentsModule, SubscriptionModule, SellersModule, UsersModule, NotificationsModule, AuditLogsModule], controllers: [CheckoutController, AdminSlipsController, AdminRefundsController], providers: [CheckoutService, SlipsService, RefundListService], exports: [CheckoutService] })
export class CheckoutModule {}
