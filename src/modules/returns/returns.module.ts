import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { DeliveryModule } from '../delivery/delivery.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { ProductsModule } from '../products/products.module.js';
import { SellersModule } from '../sellers/sellers.module.js';
import { SettlementsModule } from '../settlements/settlements.module.js';
import { StoresModule } from '../stores/stores.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminReturnsController, CourierClaimsController, MyReturnsController, SellerReturnsController } from './controllers/returns.controllers.js';
import { CourierClaim, ReturnEvent, ReturnFile, ReturnRequest } from './models/returns.models.js';
import { ReturnsRepository } from './repository/returns.repository.js';
import { ReturnStepsService } from './services/return-steps.service.js';
import { ReturnSupportService } from './services/return-support.service.js';
import { ReturnViewsService } from './services/return-views.service.js';
import { ReturnsService } from './services/returns.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([ReturnRequest, ReturnFile, ReturnEvent, CourierClaim]), OrdersModule, ProductsModule, PaymentsModule, SettlementsModule, SellersModule, StoresModule, DeliveryModule, NotificationsModule, AuditLogsModule, UsersModule],
  controllers: [MyReturnsController, SellerReturnsController, AdminReturnsController, CourierClaimsController],
  providers: [ReturnsRepository, ReturnStepsService, ReturnViewsService, ReturnsService, ReturnSupportService],
  exports: [ReturnSupportService],
})
export class ReturnsModule {}
