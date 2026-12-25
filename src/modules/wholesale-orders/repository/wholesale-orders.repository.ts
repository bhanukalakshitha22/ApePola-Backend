import { Injectable } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { WholesaleFilterDto } from '../dtos/wholesale-orders.dto.js';
import { BusinessReview, WholesaleOrder, WholesaleOrderEvent } from '../models/wholesale-orders.models.js';

@Injectable()
export class WholesaleOrdersRepository extends BaseRepository<WholesaleOrder> {
  constructor(tx: TransactionService) { super(tx, WholesaleOrder); }
  private get events() { return this.tx.manager.getRepository(WholesaleOrderEvent); }
  private get reviews() { return this.tx.manager.getRepository(BusinessReview); }

  async add(o: Partial<WholesaleOrder>) { return (await this.one((await this.repo.insert(o as never)).identifiers[0].id))!; }
  one(id: string) { return this.repo.findOneBy({ id }); }
  ofQuotation(quotationId: string) { return this.repo.findOneBy({ quotationId }); }
  locked(id: string) { return this.repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }); }
  update(id: string, change: Partial<WholesaleOrder>) { return this.repo.update({ id }, change as never); }
  list(me: string, f: WholesaleFilterDto) {
    const status = f.status ? { status: f.status } : {};
    const where = [...(f.as === 'supplier' ? [] : [{ buyerId: me, ...status }]), ...(f.as === 'buyer' ? [] : [{ supplierId: me, ...status }])];
    return this.repo.findAndCount({ where, order: { createdAt: 'DESC', id: 'ASC' }, skip: (f.page - 1) * f.size, take: f.size });
  }
  addEvent(e: Partial<WholesaleOrderEvent>) { return this.events.insert(e); }
  eventsOf(orderIds: string[]) { return this.events.find({ where: { orderId: In(orderIds) }, order: { createdAt: 'ASC' } }); }

  addReview(r: Partial<BusinessReview>) { return this.reviews.insert(r); }
  review(id: string) { return this.reviews.findOneBy({ id }); }
  reviewsOf(orderIds: string[]) { return this.reviews.findBy({ orderId: In(orderIds) }); }
  hasReviewed(orderId: string, byBusinessId: string) { return this.reviews.existsBy({ orderId, byBusinessId }); }
  lockedReview(id: string) { return this.reviews.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }); }
  updateReview(id: string, change: Partial<BusinessReview>) { return this.reviews.update({ id }, change); }
  /** False when there is already a reply. */
  async reply(id: string, text: string) { return (await this.reviews.update({ id, reply: IsNull() }, { reply: text, repliedAt: new Date() })).affected === 1; }
  reviewsAbout(aboutBusinessId: string, skip: number, take: number) { return this.reviews.findAndCount({ where: { aboutBusinessId, hiddenAt: IsNull() }, order: { createdAt: 'DESC', id: 'ASC' }, skip, take }); }
}
