import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CartModule } from '../cart/cart.module.js';
import { CommissionsModule } from '../commissions/commissions.module.js';
import { DeliveryModule } from '../delivery/delivery.module.js';
import { GeoModule } from '../geo/geo.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { ProductsModule } from '../products/products.module.js';
import { PromotionsModule } from '../promotions/promotions.module.js';
import { SellersModule } from '../sellers/sellers.module.js';
import { SettlementsModule } from '../settlements/settlements.module.js';
import { StoresModule } from '../stores/stores.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminOrdersController } from './controllers/admin-orders.controller.js';
import { MyOrdersController } from './controllers/my-orders.controller.js';
import { SellerOrdersController } from './controllers/seller-orders.controller.js';
import { Delivery, Order, OrderGift, OrderItem, Suborder, SuborderEvent } from './models/orders.models.js';
import { OrdersRepository } from './repository/orders.repository.js';
import { OrderClockService } from './services/order-clock.service.js';
import { OrderDocumentsService } from './services/order-documents.service.js';
import { OrderStepsService } from './services/order-steps.service.js';
import { OrderViewsService } from './services/order-views.service.js';
import { OrdersService } from './services/orders.service.js';
import { SellerOrdersService } from './services/seller-orders.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Order, OrderGift, Suborder, OrderItem, Delivery, SuborderEvent]), CartModule, ProductsModule, DeliveryModule, PromotionsModule, CommissionsModule, PaymentsModule, SettlementsModule, SellersModule, StoresModule, UsersModule, GeoModule, NotificationsModule],
  controllers: [MyOrdersController, SellerOrdersController, AdminOrdersController],
  providers: [OrdersRepository, OrderStepsService, OrderViewsService, OrderDocumentsService, OrdersService, SellerOrdersService, OrderClockService],
  exports: [OrdersService, OrderStepsService, OrderClockService],
})
export class OrdersModule {}
