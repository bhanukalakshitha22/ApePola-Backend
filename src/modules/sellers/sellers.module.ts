import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { GeoModule } from '../geo/geo.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PoliciesModule } from '../policies/policies.module.js';
import { StoresModule } from '../stores/stores.module.js';
import { SubscriptionModule } from '../subscription/subscription.module.js';
import { TaxonomyModule } from '../taxonomy/taxonomy.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminBankAccountsController, AdminDocumentsController, AdminSellersController, HelpApplicationsController } from './controllers/admin-sellers.controller.js';
import { SellerController } from './controllers/seller.controller.js';
import { BankAccount, Business, BusinessCategory, BusinessDocument } from './models/sellers.models.js';
import { SellersRepository } from './repository/sellers.repository.js';
import { ApplicationsService } from './services/applications.service.js';
import { ReviewsService } from './services/reviews.service.js';
import { VerificationService } from './services/verification.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Business, BusinessDocument, BankAccount, BusinessCategory]), AuthModule, UsersModule, GeoModule, TaxonomyModule, StoresModule, SubscriptionModule, NotificationsModule, AuditLogsModule, PoliciesModule],
  controllers: [SellerController, AdminSellersController, AdminDocumentsController, AdminBankAccountsController, HelpApplicationsController],
  providers: [SellersRepository, VerificationService, ApplicationsService, ReviewsService],
  exports: [ApplicationsService],
})
export class SellersModule {}
