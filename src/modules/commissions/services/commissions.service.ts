import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import { StoresService } from '../../stores/services/stores.service.js';
import type { RatesDto } from '../dtos/commissions.dto.js';
import { CommissionsRepository } from '../repository/commissions.repository.js';

@Injectable()
export class CommissionsService {
  constructor(private readonly rates: CommissionsRepository, private readonly stores: StoresService, private readonly audit: AuditLogsService, private readonly tx: TransactionService) {}
  // ---- administrator (SET-02) ----
  async list() {
    const rows = await this.rates.list();
    const shops = await this.stores.names(rows.flatMap((r) => r.storeId ?? []));
    return { normal: rows.find((r) => !r.storeId), special: rows.filter((r) => r.storeId).map((r) => ({ ...r, shop: shops.find((s) => s.id === r.storeId)!.name })) };
  }
  async save(by: string, d: RatesDto, special?: { storeId: string; endsAt: Date }) {
    if (special && special.endsAt <= new Date()) throw new BadRequestException({ code: 'DATES', message: 'The end must be in the future.' });
    if (special && !(await this.stores.names([special.storeId])).length) throw new NotFoundException({ code: 'STORE_NOT_FOUND', message: 'This shop does not exist.' });
    await this.tx.run(async () => {
      await this.tx.lock(`commission:${special?.storeId ?? 'normal'}`);
      if (special) await this.rates.endSpecial(special.storeId);
      const id = await this.rates.add({ storeId: special?.storeId ?? null, orderLimit: String(d.orderLimit), rateUpToLimit: String(d.rateUpToLimit), rateAboveLimit: String(d.rateAboveLimit), endsAt: special?.endsAt ?? null });
      await this.audit.record(by, special ? 'commission.special' : 'commission.change', 'commission_rate', id, `${d.rateUpToLimit}% / ${d.rateAboveLimit}% at Rs. ${d.orderLimit}`);
    });
    return this.list();
  }
  async endSpecial(by: string, storeId: string) {
    await this.tx.run(async () => { await this.rates.endSpecial(storeId); await this.audit.record(by, 'commission.special_end', 'store', storeId); });
    return this.list();
  }

  /** One rate for the whole product value of this seller's part, without delivery (D8, D17). `products` is in cents. */
  async of(storeId: string, products: number) {
    const r = await this.rates.current(storeId);
    const rate = products <= Math.round(Number(r.orderLimit) * 100) ? r.rateUpToLimit : r.rateAboveLimit;
    return { rate, amount: Math.round((products * Math.round(Number(rate) * 100)) / 10_000) };
  }
}
