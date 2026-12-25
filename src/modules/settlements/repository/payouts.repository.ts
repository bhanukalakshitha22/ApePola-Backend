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
  /** Sellers see the newest first. Finance works on the oldest first. */
  list(f: PayoutFilterDto, storeId?: string) { return this.repo.findAndCount({ where: { ...(storeId && { storeId }), ...(f.status && { status: f.status }) }, order: { requestedAt: storeId ? 'DESC' : 'ASC', id: 'ASC' }, skip: (f.page - 1) * f.size, take: f.size }); }
}
