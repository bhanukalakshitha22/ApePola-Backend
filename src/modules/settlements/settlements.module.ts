import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { SellersModule } from '../sellers/sellers.module.js';
import { StoresModule } from '../stores/stores.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminPayoutsController, SellerMoneyController } from './controllers/settlements.controllers.js';
import { LedgerEntry, LedgerHold, Payout } from './models/settlements.models.js';
import { LedgerRepository } from './repository/ledger.repository.js';
import { PayoutsRepository } from './repository/payouts.repository.js';
import { LedgerService } from './services/ledger.service.js';
import { PayoutsService } from './services/payouts.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([LedgerHold, LedgerEntry, Payout]), PaymentsModule, SellersModule, StoresModule, UsersModule, NotificationsModule, AuditLogsModule],
  controllers: [SellerMoneyController, AdminPayoutsController],
  providers: [LedgerRepository, PayoutsRepository, LedgerService, PayoutsService],
  exports: [LedgerService],
})
export class SettlementsModule {}
