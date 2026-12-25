import { Injectable } from '@nestjs/common';
import { PaymentStatus as S, PayMethod, SlipStatus } from '../enums/payments.enums.js';
import type { BankSlip, Payment } from '../models/payments.models.js';
import { PaymentsRepository } from '../repository/payments.repository.js';

export type { BankSlip, Payment };
type What = { orderId: string } | { businessId: string };

/** Saving and finding payments, for the checkout module. */
@Injectable()
export class PaymentRecordsService {
  constructor(private readonly payments: PaymentsRepository) {}
  /** Trying again uses the same open payment (PAY-04). */
  async start(what: What, userId: string, method: PayMethod, amount: string) {
    return (await this.payments.open(what, method, amount)) ?? (await this.payments.add({ ...what, userId, method, amount, status: S.Waiting }));
  }
  /** A second payment by mistake gets its own row, so it can be given back. */
  addExtra(p: Payment, amount: string, gatewayRef: string, gatewayMethod: string | null, at: Date) {
    return this.payments.add({ orderId: p.orderId, businessId: p.businessId, userId: p.userId, method: p.method, amount, status: S.Paid, isExtra: true, gatewayRef, gatewayMethod, paidAt: at });
  }
  byReference(reference: string) { return this.payments.byReference(reference); }
  byId(id: string) { return this.payments.byId(id); }
  byIds(ids: string[]) { return this.payments.byIds(ids); }
  locked(id: string) { return this.payments.locked(id); }
  async update(id: string, change: Partial<Payment>) { await this.payments.update(id, change); }
  addMessage(paymentId: string, eventKey: string, payload: object) { return this.payments.addMessage(paymentId, eventKey, payload); }
  async toAsk() { return (await this.payments.toAsk()).map((r) => r.id); }

  async ofOrder(orderId: string) {
    const rows = await this.payments.listOfOrder(orderId);
    const slips = await this.payments.slipsOf(rows.map((r) => r.id));
    return rows.map((p) => ({ reference: p.reference, method: p.method, status: p.status, amount: p.amount, createdAt: p.createdAt, paidAt: p.paidAt, slips: slips.filter((s) => s.paymentId === p.id).map((s) => ({ status: s.status, reason: s.reason, sentAt: s.createdAt })) }));
  }
  async addSlip(paymentId: string, fileKey: string) { await this.payments.addSlip({ paymentId, fileKey, status: SlipStatus.Waiting }); }
  slip(id: string) { return this.payments.slip(id); }
  lockedSlip(id: string) { return this.payments.lockedSlip(id); }
  async updateSlip(id: string, change: Partial<BankSlip>) { await this.payments.updateSlip(id, change); }
  slips(status: SlipStatus | undefined, skip: number, take: number) { return this.payments.slipList(status, skip, take); }
  referenceUsed(reference: string) { return this.payments.referenceUsed(reference); }
}
