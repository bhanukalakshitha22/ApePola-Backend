import { Injectable } from '@nestjs/common';
import { In, IsNull, Not } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { PaymentFilterDto } from '../dtos/payments.dto.js';
import { PaymentStatus as S, PayMethod, SlipStatus } from '../enums/payments.enums.js';
import { BankSlip, Payment } from '../models/payments.models.js';

@Injectable()
export class PaymentsRepository extends BaseRepository<Payment> {
  constructor(tx: TransactionService) { super(tx, Payment); }
  private get slips() { return this.tx.manager.getRepository(BankSlip); }

  async add(p: Partial<Payment>) { const { identifiers } = await this.repo.insert(p); return (await this.repo.findOneBy({ id: identifiers[0].id }))!; }
  byId(id: string) { return this.repo.findOneBy({ id }); }
  byIds(ids: string[]) { return this.repo.findBy({ id: In(ids) }); }
  byReference(reference: string) { return this.repo.findOneBy({ reference }); }
  locked(id: string) { return this.repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }); }
  update(id: string, change: Partial<Payment>) { return this.repo.update({ id }, change); }
  /** A payment that was started and is still open. */
  open(what: { orderId: string } | { businessId: string }, method: PayMethod, amount: string) { return this.repo.findOneBy({ ...what, method, amount, status: S.Waiting }); }
  /** The one payment that counts for this order. */
  ofOrder(orderId: string) { return this.repo.findOneBy({ orderId, status: In([S.Paid, S.ChargedBack]), isExtra: false }); }
  listOfOrder(orderId: string) { return this.repo.find({ where: { orderId }, order: { createdAt: 'DESC' } }); }
  search(f: PaymentFilterDto) {
    const q = this.repo.createQueryBuilder('p');
    if (f.status) q.andWhere('p.status = :s', { s: f.status });
    if (f.q) q.andWhere('(p.reference = :q OR p.gatewayRef = :q OR p.orderId IN (SELECT id FROM orders WHERE number = :q))', { q: f.q.toUpperCase() });
    return q.orderBy('p.createdAt', 'DESC').addOrderBy('p.id').skip((f.page - 1) * f.size).take(f.size).getManyAndCount();
  }

  /** False when this message was already used (PAY-03). */
  async addMessage(paymentId: string, eventKey: string, payload: object) {
    return (await this.query('INSERT INTO payment_messages (payment_id, event_key, payload) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING id', [paymentId, eventKey, payload])).length > 0;
  }

  /** Ask PayHere about payments without a message, and about missing fees. A few at a time, because PayHere allows 20 questions in 10 seconds. */
  toAsk() {
    return this.query<{ id: string }>(`SELECT id FROM payments WHERE method <> 'bank' AND NOT is_extra AND created_at < now() - interval '3 minutes'
      AND ((status IN ('waiting','failed') AND created_at > now() - interval '2 days') OR (status = 'paid' AND gateway_fee IS NULL))
      AND (checked_at IS NULL OR checked_at < now() - CASE WHEN created_at > now() - interval '1 hour' THEN interval '4 minutes' ELSE interval '1 hour' END)
      ORDER BY checked_at NULLS FIRST, created_at LIMIT 15`);
  }

  // ---- bank slips ----
  addSlip(s: Partial<BankSlip>) { return this.slips.insert(s); }
  slip(id: string) { return this.slips.findOneBy({ id }); }
  lockedSlip(id: string) { return this.slips.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }); }
  updateSlip(id: string, change: Partial<BankSlip>) { return this.slips.update({ id }, change); }
  slipsOf(paymentIds: string[]) { return this.slips.find({ where: { paymentId: In(paymentIds) }, order: { createdAt: 'DESC' } }); }
  /** The oldest waiting slip first. Decided ones: the newest first. */
  slipList(status: SlipStatus | undefined, skip: number, take: number) { return this.slips.findAndCount({ where: status ? { status } : {}, order: { createdAt: status === SlipStatus.Waiting ? 'ASC' : 'DESC', id: 'ASC' }, skip, take }); }
  referenceUsed(bankReference: string) { return this.slips.existsBy({ bankReference }); }
  feesMissing() { return this.repo.countBy({ status: S.Paid, gatewayFee: IsNull(), isExtra: false, method: Not(PayMethod.Bank) }); }
}
