import { Module } from '@nestjs/common';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { ProductsModule } from '../products/products.module.js';
import { SellersModule } from '../sellers/sellers.module.js';
import { SettlementsModule } from '../settlements/settlements.module.js';
import { StoresModule } from '../stores/stores.module.js';
import { AdminReportsController, SellerReportsController } from './controllers/reports.controllers.js';
import { ReportsRepository } from './repository/reports.repository.js';
import { ReportsService } from './services/reports.service.js';

/** Sales and commission reports (REP). It only reads. */
@Module({ imports: [ProductsModule, SellersModule, SettlementsModule, StoresModule, AuditLogsModule], controllers: [SellerReportsController, AdminReportsController], providers: [ReportsRepository, ReportsService] })
export class ReportsModule {}
