import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard.js';
import { B2bModule } from './modules/b2b/b2b.module.js';
import { BuyingRequirementsModule } from './modules/buying-requirements/buying-requirements.module.js';
import { CartModule } from './modules/cart/cart.module.js';
import { ChatModule } from './modules/chat/chat.module.js';
import { CheckoutModule } from './modules/checkout/checkout.module.js';
import { ContentModule } from './modules/content/content.module.js';
import { PoliciesModule } from './modules/policies/policies.module.js';
import { CustomOrdersModule } from './modules/custom-orders/custom-orders.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { ReturnsModule } from './modules/returns/returns.module.js';
import { ReviewsModule } from './modules/reviews/reviews.module.js';
import { SupportModule } from './modules/support/support.module.js';
import { DeliveryModule } from './modules/delivery/delivery.module.js';
import { GeoModule } from './modules/geo/geo.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { ProductsModule } from './modules/products/products.module.js';
import { PromotionsModule } from './modules/promotions/promotions.module.js';
import { QuotationsModule } from './modules/quotations/quotations.module.js';
import { RolesGuard } from './modules/roles/guards/roles.guard.js';
import { RolesModule } from './modules/roles/roles.module.js';
import { SellersModule } from './modules/sellers/sellers.module.js';
import { SettlementsModule } from './modules/settlements/settlements.module.js';
import { StoresModule } from './modules/stores/stores.module.js';
import { SubscriptionModule } from './modules/subscription/subscription.module.js';
import { TaxonomyModule } from './modules/taxonomy/taxonomy.module.js';
import { UploadsModule } from './modules/uploads/uploads.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { WholesaleOrdersModule } from './modules/wholesale-orders/wholesale-orders.module.js';
import { ServicesModule } from './services/services.module.js';

/** The API: all modules in one application (a modular monolith). */
@Module({
  imports: [ServicesModule, HealthModule, UploadsModule, AuditLogsModule, GeoModule, TaxonomyModule, RolesModule, UsersModule, NotificationsModule, AuthModule, SubscriptionModule, StoresModule, SellersModule, ProductsModule, DeliveryModule, PromotionsModule, CartModule, PaymentsModule, SettlementsModule, OrdersModule, CheckoutModule, B2bModule, ChatModule, BuyingRequirementsModule, WholesaleOrdersModule, ContentModule, PoliciesModule, CustomOrdersModule, ReportsModule, ReturnsModule, ReviewsModule, SupportModule, QuotationsModule],
  // The order matters: first who you are, then what you may do.
  providers: [{ provide: APP_GUARD, useClass: JwtAuthGuard }, { provide: APP_GUARD, useClass: RolesGuard }],
})
export class AppModule {}
