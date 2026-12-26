import { Injectable } from '@nestjs/common';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { PayoutFilterDto } from '../dtos/settlements.dto.js';
import { Payout } from '../models/settlements.models.js';

@Injectable()
export class PayoutsRepository extends BaseRepository<Payout> {
  constructor(tx: TransactionService) { super(tx, Payout); }
  async add(p: Partial<Payout>) { const { identifiers } = await this.repo.insert(p); return (await this.byId(identifiers[0].id))!; }
  byId(id: string) { return this.repo.findOneBy({ id }); }
  locked(id: string) { return this.repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }); }
  update(id: string, change: Partial<Payout>) { return this.repo.update({ id }, change); }
  referenceUsed(bankReference: string) { return this.repo.existsBy({ bankReference }); }
  async counts() { return Object.fromEntries((await this.query<{ status: string; n: number }>('SELECT status, count(*)::int AS n FROM payouts GROUP BY status')).map((r) => [r.status, r.n])); }
  /** What a shop already asked for: on the way to its bank account, and paid. */
  async sums(storeId: string) {
    return (await this.query<{ onTheWay: string; paidOut: string }>(`SELECT coalesce(sum(amount) FILTER (WHERE status IN ('requested', 'processing')), 0)::numeric(12,2) AS "onTheWay",
      coalesce(sum(amount) FILTER (WHERE status = 'paid'), 0)::numeric(12,2) AS "paidOut" FROM payouts WHERE store_id = $1`, [storeId]))[0];
  }
  /** Sellers see the newest first. Finance works on the oldest first, and sees finished ones with the newest first. */
  list(f: PayoutFilterDto, storeId?: string) {
    const order = f.status === 'paid' ? { paidAt: 'DESC' as const } : { requestedAt: storeId || f.status === 'rejected' ? ('DESC' as const) : ('ASC' as const) };
    return this.repo.findAndCount({ where: { ...(storeId && { storeId }), ...(f.status && { status: f.status }) }, order: { ...order, id: 'ASC' }, skip: (f.page - 1) * f.size, take: f.size });
  }
}
