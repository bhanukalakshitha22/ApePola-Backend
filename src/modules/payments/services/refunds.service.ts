import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { PayHereService } from '../../../services/payhere/payhere.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import type { BankDetailsDto, RefundFilterDto } from '../dtos/payments.dto.js';
import { PaymentStatus, PayMethod, RefundStatus as S } from '../enums/payments.enums.js';
import type { Payment, Refund } from '../models/payments.models.js';
import { PaymentsRepository } from '../repository/payments.repository.js';
import { RefundsRepository } from '../repository/refunds.repository.js';

/** Money back to the buyer (RET-05). Finance approves every one. */
@Injectable()
export class RefundsService {
  private readonly log = new Logger(RefundsService.name);
  constructor(
    private readonly refunds: RefundsRepository, private readonly payments: PaymentsRepository, private readonly payhere: PayHereService,
    private readonly notifications: NotificationsService, private readonly audit: AuditLogsService, private readonly tx: TransactionService,
  ) {}

  /** For a cancelled parcel. Call it inside the transaction of the order. `amount` in rupees. */
  async openForOrder(orderId: string, suborderId: string, amount: string, reason: string): Promise<string | null> {
    if (Number(amount) === 0) return null;
    const p = await this.payments.ofOrder(orderId);
    if (!p) { this.log.error(`Order ${orderId} was cancelled, but it has no payment to give back`); return null; }
    return this.open(p, amount, reason, suborderId);
  }
  async open(p: Payment, amount: string, reason: string, suborderId: string | null = null) {
    // Never more than the customer paid (RET-03).
    if (Math.round((Number(await this.refunds.total(p.id)) + Number(amount)) * 100) > Math.round(Number(p.amount) * 100)) throw new ConflictException({ code: 'REFUND_TOO_HIGH', message: 'The refunds would be higher than the payment.' });
    const bank = p.method === PayMethod.Bank;
    const r = await this.refunds.add({ paymentId: p.id, suborderId, userId: p.userId, amount, reason, method: bank ? 'bank' : 'payhere', status: bank ? S.AccountNeeded : S.Requested });
    if (bank) await this.notifications.notify(p.userId, E.RefundNeedsAccount, { number: r.number, amount: r.amount });
    return r.id;
  }
  async states(ids: string[]) { return new Map((await this.refunds.byIds(ids)).map((r) => [r.id, { number: r.number, status: r.status, amount: r.amount, paidAt: r.paidAt }])); }

  // ---- the buyer ----
  async mine(userId: string) {
    const refunds = await this.refunds.ofUser(userId);
    const orders = new Map((await this.payments.byIds(refunds.map((r) => r.paymentId))).map((p) => [p.id, p.orderId]));
    return refunds.map((r) => ({ id: r.id, number: r.number, orderId: orders.get(r.paymentId) ?? null, suborderId: r.suborderId, amount: r.amount, method: r.method, status: r.status === S.Failed ? S.Processing : r.status, last4: r.bankAccount?.accountNumber.slice(-4) ?? null, createdAt: r.createdAt, paidAt: r.paidAt }));
  }
  setAccount(userId: string, id: string, d: BankDetailsDto) {
    return this.tx.run(async () => {
      const r = await this.refunds.locked(id);
      if (r?.userId !== userId) throw this.missing();
      if (r.method !== 'bank' || ![S.AccountNeeded, S.Requested].includes(r.status)) throw this.wrong(r);
      await this.refunds.update(id, { bankAccount: { bank: d.bank, branch: d.branch, accountName: d.accountName, accountNumber: d.accountNumber }, status: S.Requested });
      return this.mine(userId);
    });
  }

  // ---- finance ----
  async list(f: RefundFilterDto) {
    const [rows, total] = await this.refunds.list(f);
    const payments = await this.payments.byIds(rows.map((r) => r.paymentId));
    const page = paged(rows.map((r) => { const p = payments.find((x) => x.id === r.paymentId)!; return { ...r, payment: { reference: p.reference, orderId: p.orderId, amount: p.amount, status: p.status, method: p.method, gatewayRef: p.gatewayRef } }; }), total, f);
    return { ...page, counts: await this.refunds.counts() };
  }
  /** Card and LankaQR: PayHere gives the money back. Bank: finance makes the transfer, and then sends the reference. */
  async approve(by: string, id: string) {
    const { r, p } = await this.step(by, id, 'approve', [S.Requested, S.Failed], async (r, p) => {
      if (p.status === PaymentStatus.ChargedBack) throw new ConflictException({ code: 'CHARGED_BACK', message: 'The bank already took this money back for the customer.' });
      await this.refunds.update(id, { status: S.Processing, problem: null, handledBy: by });
      return { r, p };
    });
    if (r.method === 'payhere') {
      // Saved as "processing" first. If the answer gets lost, nobody sends the money a second time by mistake.
      const answer = await this.payhere.refund(p.gatewayRef!, r.amount, `${r.number} ${p.reference}`);
      if (answer.ok) await this.finish(id, by, answer.reference);
      else await this.refunds.update(id, answer.sure ? { status: S.Failed, problem: answer.message } : { problem: `No clear answer from PayHere. Look in the PayHere portal first. (${answer.message})` });
    }
    return this.refunds.byId(id);
  }
  /** After a bank transfer, or after finding a PayHere refund in the portal. */
  async markPaid(by: string, id: string, reference: string) {
    await this.step(by, id, 'paid', [S.Processing], async () => this.finish(id, by, reference), reference);
    return this.refunds.byId(id);
  }
  async markFailed(by: string, id: string, reason: string) {
    await this.step(by, id, 'failed', [S.Processing], () => this.refunds.update(id, { status: S.Failed, problem: reason }), reason);
    return this.refunds.byId(id);
  }
  /** When PayHere cannot give it back, or the bank did not accept the account. The buyer gives a new bank account. */
  async useBank(by: string, id: string) {
    await this.step(by, id, 'use_bank', [S.Requested, S.Failed], async (r) => {
      if (r.method === 'bank' && r.status !== S.Failed) throw this.wrong(r);
      await this.refunds.update(id, { method: 'bank', status: S.AccountNeeded, bankAccount: null, problem: null });
      await this.notifications.notify(r.userId, E.RefundNeedsAccount, { number: r.number, amount: r.amount });
    });
    return this.refunds.byId(id);
  }

  private finish(id: string, by: string, reference: string) {
    return this.tx.run(async () => {
      const r = (await this.refunds.locked(id))!;
      if (r.status !== S.Processing) throw this.wrong(r);
      await this.refunds.update(id, { status: S.Paid, reference, paidAt: new Date(), problem: null, handledBy: by });
      await this.notifications.notify(r.userId, E.RefundPaid, { number: r.number, amount: r.amount, how: r.method });
    });
  }
  private step<T>(by: string, id: string, action: string, from: S[], work: (r: Refund, p: Payment) => Promise<T>, note?: string) {
    return this.tx.run(async () => {
      const r = await this.refunds.locked(id);
      if (!r) throw this.missing();
      if (r.userId === by) throw new ForbiddenException({ code: 'OWN_REFUND', message: 'Someone else must handle your own refund.' });
      if (!from.includes(r.status)) throw this.wrong(r);
      await this.audit.record(by, `refund.${action}`, 'refund', id, note);
      return work(r, (await this.payments.byId(r.paymentId))!);
    });
  }
  private missing() { return new NotFoundException({ code: 'REFUND_NOT_FOUND', message: 'This refund does not exist.' }); }
  private wrong(r: Refund) { return new ConflictException({ code: 'STATUS', message: 'This is not possible with the current status.', status: r.status }); }
}
