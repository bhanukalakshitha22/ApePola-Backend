import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeliveryModule } from '../delivery/delivery.module.js';
import { GeoModule } from '../geo/geo.module.js';
import { ProductsModule } from '../products/products.module.js';
import { PromotionsModule } from '../promotions/promotions.module.js';
import { CartController } from './controllers/cart.controller.js';
import { CartItem } from './models/cart-item.model.js';
import { CartRepository } from './repository/cart.repository.js';
import { CartService } from './services/cart.service.js';
import { QuoteService } from './services/quote.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([CartItem]), ProductsModule, DeliveryModule, PromotionsModule, GeoModule],
  controllers: [CartController], providers: [CartRepository, CartService, QuoteService], exports: [CartService, QuoteService],
})
export class CartModule {}
