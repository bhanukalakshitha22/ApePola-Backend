import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { SellersModule } from '../sellers/sellers.module.js';
import { StoresModule } from '../stores/stores.module.js';
import { SubscriptionModule } from '../subscription/subscription.module.js';
import { TaxonomyModule } from '../taxonomy/taxonomy.module.js';
import { AdminProductsController } from './controllers/admin-products.controller.js';
import { CatalogController, FavouritesController } from './controllers/catalog.controller.js';
import { SellerProductsController } from './controllers/seller-products.controller.js';
import { PriceTier, Product, ProductAvailability, ProductChange, ProductImage, ProductTranslation, ProductVariant, StockMovement } from './models/products.models.js';
import { CatalogRepository } from './repository/catalog.repository.js';
import { ProductsRepository } from './repository/products.repository.js';
import { StockRepository } from './repository/stock.repository.js';
import { CatalogService } from './services/catalog.service.js';
import { PlanEndsService } from './services/plan-ends.service.js';
import { ProductChecksService } from './services/product-checks.service.js';
import { ProductsService } from './services/products.service.js';
import { StockService } from './services/stock.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Product, ProductTranslation, ProductImage, ProductChange, ProductVariant, StockMovement, PriceTier, ProductAvailability]), SellersModule, StoresModule, TaxonomyModule, SubscriptionModule, NotificationsModule, AuditLogsModule],
  controllers: [SellerProductsController, AdminProductsController, CatalogController, FavouritesController],
  providers: [ProductsRepository, StockRepository, CatalogRepository, StockService, ProductsService, ProductChecksService, CatalogService, PlanEndsService],
  exports: [StockService, CatalogService, ProductsRepository, PlanEndsService],
})
export class ProductsModule {}
