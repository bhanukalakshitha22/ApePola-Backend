import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { GeoModule } from '../geo/geo.module.js';
import { SellersModule } from '../sellers/sellers.module.js';
import { StoresModule } from '../stores/stores.module.js';
import { AdminCouriersController, PublicDeliveryController, SellerDeliveryController } from './controllers/delivery.controller.js';
import { Courier, StoreCourier, StoreDeliveryArea, StoreDeliverySettings } from './models/delivery.models.js';
import { DeliveryRepository } from './repository/delivery.repository.js';
import { DeliveryService } from './services/delivery.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Courier, StoreCourier, StoreDeliverySettings, StoreDeliveryArea]), StoresModule, SellersModule, GeoModule, AuditLogsModule],
  controllers: [PublicDeliveryController, SellerDeliveryController, AdminCouriersController],
  providers: [DeliveryRepository, DeliveryService],
  exports: [DeliveryService],
})
export class DeliveryModule {}
