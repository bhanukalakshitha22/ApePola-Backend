import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProductsModule } from '../products/products.module.js';
import { SellersModule } from '../sellers/sellers.module.js';
import { StoresModule } from '../stores/stores.module.js';
import { B2bController, OffersController } from './controllers/b2b.controllers.js';
import { B2bProfile, BusinessBlock, WholesaleOffer, WholesalePriceTier } from './models/b2b.models.js';
import { B2bRepository } from './repository/b2b.repository.js';
import { AccessService } from './services/access.service.js';
import { DirectoryService } from './services/directory.service.js';
import { OffersService } from './services/offers.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([B2bProfile, WholesaleOffer, WholesalePriceTier, BusinessBlock]), SellersModule, StoresModule, ProductsModule],
  controllers: [B2bController, OffersController], providers: [B2bRepository, AccessService, OffersService, DirectoryService], exports: [AccessService, OffersService],
})
export class B2bModule {}
