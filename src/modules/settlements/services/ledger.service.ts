import { Injectable, Logger } from '@nestjs/common';
import { paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { PaymentsService } from '../../payments/services/payments.service.js';
import type { StatementDto } from '../dtos/settlements.dto.js';
import type { EntryType, LedgerHold } from '../models/settlements.models.js';
import { LedgerRepository } from '../repository/ledger.repository.js';
import { feePart, MIN_PAYOUT } from '../validators/settlement-rules.js';

const cents = (v: string | number) => Math.round(Number(v) * 100);
const money = (c: number) => (c / 100).toFixed(2);
/** Amounts in cents. */
export type ParcelMoney = { suborderId: string; number: string; storeId: string; orderId: string; products: number; delivery: number; commission: number; paidBefore: number; paidPart: number; paidTotal: number; until: Date };

/** What each seller has earned (4.4, SET-01, SET-03). */
@Injectable()
export class LedgerService {
  private readonly log = new Logger(LedgerService.name);
  constructor(private readonly ledger: LedgerRepository, private readonly payments: PaymentsService, private readonly tx: TransactionService) {}

  /** When a parcel is delivered. Call it inside the transaction of the order. */
  async earn(m: ParcelMoney) {
    const hold = { suborderId: m.suborderId, storeId: m.storeId, orderId: m.orderId, number: m.number, paidBefore: money(m.paidBefore), paidPart: money(m.paidPart), paidTotal: money(m.paidTotal), holdUntil: m.until };
    await this.ledger.addHold(hold);
    for (const [type, amount] of [['sale', m.products], ['delivery', m.delivery], ['commission', -m.commission]] as const) await this.line(hold, type, amount);
    await this.takeFee(hold);
  }
  /** The return period is over. The money becomes available as soon as the payment fee is known (SET-08). */
  async end(suborderId: string) {
    await this.ledger.updateHold(suborderId, { endedAt: new Date() });
    await this.release(suborderId);
  }
  /** An open dispute keeps the money of this parcel on hold (SUP-03). Money that was released before stays with the seller. */
  dispute(suborderId: string, ticketId: string) {
    return this.tx.run(async () => { await this.ledger.lockedHold(suborderId); await this.ledger.addDispute(suborderId, ticketId); });
  }
  disputeOver(ticketId: string) {
    return this.tx.run(async () => { const id = await this.ledger.endDispute(ticketId); if (id) await this.release(id); });
  }
  /** A refund that the seller pays: the sale and the delivery go back, and so does the commission (RET-04). Amounts in cents. The payment fee stays, because it was really paid. */
  async takeBack(m: { suborderId: string; returnId: string; storeId: string; number: string; products: number; delivery: number; commission: number }) {
    for (const [type, amount] of [['refund', -m.products], ['refund_delivery', -m.delivery], ['refund_commission', m.commission]] as const)
      if (amount) await this.ledger.add({ storeId: m.storeId, suborderId: m.suborderId, returnId: m.returnId, type, amount: money(amount), reference: m.number });
  }
  /** Every minute: money that waited for the fee. */
  async releaseAll() {
    for (const id of await this.ledger.toRelease()) await this.release(id).catch((e) => this.log.error(`Money of parcel ${id}`, e instanceof Error ? e.stack : String(e)));
  }
  private release(suborderId: string) {
    return this.tx.run(async () => {
      const h = await this.ledger.lockedHold(suborderId);
      if (!h?.endedAt || h.releasedAt || (await this.ledger.inDispute(suborderId)) || !(await this.takeFee(h))) return;
      await this.ledger.updateHold(suborderId, { releasedAt: new Date() });
    });
  }
  private async takeFee(h: Pick<LedgerHold, 'suborderId' | 'storeId' | 'orderId' | 'number' | 'paidBefore' | 'paidPart' | 'paidTotal'>) {
    // Nothing was paid, for example with a code for the whole order.
    const fee = cents(h.paidTotal) ? await this.payments.feeOf(h.orderId) : '0';
    if (fee === null) return false;
    if (!(await this.ledger.hasFee(h.suborderId))) await this.line(h, 'fee', -feePart(cents(fee), cents(h.paidBefore), cents(h.paidPart), cents(h.paidTotal)));
    return true;
  }
  private async line(h: { suborderId: string; storeId: string; number: string }, type: EntryType, amount: number) {
    if (amount) await this.ledger.add({ storeId: h.storeId, suborderId: h.suborderId, type, amount: money(amount), reference: h.number });
  }

  async balance(storeId: string) { return { ...(await this.ledger.balance(storeId)), smallestPayout: money(MIN_PAYOUT * 100) }; }
  async statement(storeId: string, f: StatementDto) {
    const rows = await this.ledger.statement(storeId, f);
    return paged(rows.map(({ total: _t, ...r }) => r), Number(rows[0]?.total ?? 0), f);
  }
}
