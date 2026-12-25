import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommissionsModule } from '../commissions/commissions.module.js';
import { DeliveryModule } from '../delivery/delivery.module.js';
import { GeoModule } from '../geo/geo.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { ProductsModule } from '../products/products.module.js';
import { SellersModule } from '../sellers/sellers.module.js';
import { StoresModule } from '../stores/stores.module.js';
import { TaxonomyModule } from '../taxonomy/taxonomy.module.js';
import { UsersModule } from '../users/users.module.js';
import { CustomSettingsController, MyCustomRequestsController, SellerCustomRequestsController } from './controllers/custom-orders.controllers.js';
import { CustomOffer, CustomRequest, CustomRequestEvent, CustomRequestFile, CustomSettings } from './models/custom-orders.models.js';
import { CustomOrdersRepository } from './repository/custom-orders.repository.js';
import { CustomOrdersService } from './services/custom-orders.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([CustomSettings, CustomRequest, CustomRequestFile, CustomOffer, CustomRequestEvent]), OrdersModule, ProductsModule, StoresModule, SellersModule, CommissionsModule, DeliveryModule, TaxonomyModule, GeoModule, UsersModule, NotificationsModule],
  controllers: [MyCustomRequestsController, SellerCustomRequestsController, CustomSettingsController],
  providers: [CustomOrdersRepository, CustomOrdersService],
})
export class CustomOrdersModule {}
