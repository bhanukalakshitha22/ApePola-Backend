import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { RefundFilterDto } from '../dtos/payments.dto.js';
import { Refund } from '../models/payments.models.js';

@Injectable()
export class RefundsRepository extends BaseRepository<Refund> {
  constructor(tx: TransactionService) { super(tx, Refund); }
  async add(r: Partial<Refund>) { const { identifiers } = await this.repo.insert(r as never); return (await this.repo.findOneBy({ id: identifiers[0].id }))!; }
  byId(id: string) { return this.repo.findOneBy({ id }); }
  byIds(ids: string[]) { return this.repo.findBy({ id: In(ids) }); }
  locked(id: string) { return this.repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }); }
  update(id: string, change: Partial<Refund>) { return this.repo.update({ id }, change as never); }
  async total(paymentId: string) { return (await this.query<{ sum: string }>('SELECT coalesce(sum(amount), 0) AS sum FROM refunds WHERE payment_id = $1', [paymentId]))[0].sum; }
  ofUser(userId: string) { return this.repo.find({ where: { userId }, order: { createdAt: 'DESC' }, take: 100 }); }
  list(f: RefundFilterDto) { return this.repo.findAndCount({ where: f.status ? { status: f.status } : {}, order: { createdAt: 'ASC', id: 'ASC' }, skip: (f.page - 1) * f.size, take: f.size }); }
}
