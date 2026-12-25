import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { AdminPaymentsController, AdminRefundsController, MyRefundsController } from './controllers/payments.controllers.js';
import { BankSlip, Payment, Refund } from './models/payments.models.js';
import { PaymentsRepository } from './repository/payments.repository.js';
import { RefundsRepository } from './repository/refunds.repository.js';
import { PaymentRecordsService } from './services/payment-records.service.js';
import { PaymentsService } from './services/payments.service.js';
import { RefundsService } from './services/refunds.service.js';

/** The records of payments and refunds. How a customer pays is in the checkout module, because that needs the orders too. */
@Module({
  imports: [TypeOrmModule.forFeature([Payment, BankSlip, Refund]), NotificationsModule, AuditLogsModule],
  controllers: [MyRefundsController, AdminPaymentsController, AdminRefundsController],
  providers: [PaymentsRepository, RefundsRepository, PaymentsService, PaymentRecordsService, RefundsService],
  exports: [PaymentsService, PaymentRecordsService, RefundsService],
})
export class PaymentsModule {}
