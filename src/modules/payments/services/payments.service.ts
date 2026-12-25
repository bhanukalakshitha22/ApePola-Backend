import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import type { PaymentFilterDto } from '../dtos/payments.dto.js';
import { PaymentStatus as S, PayMethod } from '../enums/payments.enums.js';
import { PaymentsRepository } from '../repository/payments.repository.js';

/** Facts about payments, for other modules and for finance. */
@Injectable()
export class PaymentsService {
  constructor(private readonly payments: PaymentsRepository, private readonly audit: AuditLogsService, private readonly tx: TransactionService) {}

  /** The fee for an order, in rupees. Null means: not known yet, or the money is in dispute, so do not release it. */
  async feeOf(orderId: string): Promise<string | null> {
    const p = await this.payments.ofOrder(orderId);
    if (!p || p.status !== S.Paid) return null;
    return p.method === PayMethod.Bank ? '0' : p.gatewayFee;
  }

  async search(f: PaymentFilterDto) {
    const [items, total] = await this.payments.search(f);
    return { ...paged(items, total, f), feesMissing: await this.payments.feesMissing() };
  }
  /** When PayHere cannot be asked. A fee that was used already never changes (SET-04). */
  setFee(by: string, id: string, fee: number) {
    return this.tx.run(async () => {
      const p = await this.payments.locked(id);
      if (!p) throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'This payment does not exist.' });
      if (p.status !== S.Paid || p.method === PayMethod.Bank || p.gatewayFee !== null) throw new ConflictException({ code: 'FEE_FIXED', message: 'This payment needs no fee, or it is already saved.' });
      if (fee > Number(p.amount)) throw new ConflictException({ code: 'FEE_TOO_HIGH', message: 'The fee cannot be higher than the payment.' });
      await this.payments.update(id, { gatewayFee: fee.toFixed(2) });
      await this.audit.record(by, 'payment.fee', 'payment', id, fee.toFixed(2));
      return this.payments.byId(id);
    });
  }
}
