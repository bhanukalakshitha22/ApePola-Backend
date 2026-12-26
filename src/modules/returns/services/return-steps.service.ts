import { ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { SentFile } from '../../../common/files.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { StorageService } from '../../../services/storage/storage.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { OrderStepsService } from '../../orders/services/order-steps.service.js';
import { RefundsService } from '../../payments/services/refunds.service.js';
import { cents, money } from '../../products/services/prices.js';
import { LedgerService } from '../../settlements/services/ledger.service.js';
import type { AnswerReturnDto } from '../dtos/returns.dto.js';
import { Fault, ReturnOutcome as O, ReturnReason, ReturnStatus as S } from '../enums/returns.enums.js';
import type { ReturnEvent, ReturnRequest } from '../models/returns.models.js';
import { ReturnsRepository } from '../repository/returns.repository.js';
import { commissionPart, refundParts } from '../validators/return-rules.js';

type Work = Parameters<OrderStepsService['changeParcel']>[1];
export type FullOrder = Parameters<Work>[0];
export type Parcel = Parameters<Work>[1];
export type Who = { id: string | null; as: ReturnEvent['byWhom'] };
export type Case = { r: ReturnRequest; o: FullOrder; p: Parcel; ownerId: string };

/** The steps that customers, sellers, support and the clock share. The order is locked, so two people never change one return together. */
@Injectable()
export class ReturnStepsService {
  constructor(
    private readonly returns: ReturnsRepository, private readonly orders: OrderStepsService, private readonly refunds: RefundsService, private readonly ledger: LedgerService,
    private readonly notifications: NotificationsService, private readonly storage: StorageService, private readonly tx: TransactionService,
  ) {}

  /** `may` says if this person can work on it. Everyone else sees "not found". */
  async change(id: string, may: (c: Case) => boolean, work: (c: Case) => Promise<void>) {
    const found = await this.returns.byId(id);
    if (!found) throw this.missing();
    await this.orders.changeParcel(found.suborderId, async (o, p) => {
      const c = { r: (await this.returns.byId(id))!, o, p, ownerId: (await this.orders.shops([p])).get(p.storeId)!.ownerId };
      if (!may(c)) throw this.missing();
      if (c.r.closedAt) throw this.wrong(c.r);
      await work(c);
    });
  }
  async set(r: ReturnRequest, change: Partial<ReturnRequest>, who: Who, step: string, text: string | null = null) {
    await this.returns.update(r.id, change);
    Object.assign(r, change);
    await this.returns.addEvent({ returnId: r.id, userId: who.id, byWhom: who.as, step, text });
  }

  /** The money, checked against everything that was paid and given back before (RET-03). */
  async parts({ r, p }: Case, d: { amount?: number; withDelivery?: boolean }) {
    const earlier = (await this.returns.ofParcel(p.id)).filter((x) => x.id !== r.id && x.outcome === O.Refund);
    const parts = refundParts(p, p.items.find((i) => i.id === r.orderItemId)!, r.quantity, earlier, d);
    if (parts.tooMuch) throw new UnprocessableEntityException({ code: 'REFUND_TOO_HIGH', message: `The most for these products is Rs. ${money(parts.most)}.`, most: money(parts.most) });
    return parts;
  }

  /** The shop or support says yes. Then the product comes back first, or the refund starts at once. */
  async refund(c: Case, d: AnswerReturnDto, who: Who, fault: Fault, askCustomer: boolean) {
    const x = await this.parts(c, d);
    const sendBack = this.sendBack(c.r, d);
    const needsAgreement = askCustomer && x.isPartial;
    await this.set(c.r, {
      status: S.Approved, outcome: O.Refund, fault, sendBack, needsAgreement, amount: money(x.amount), deliveryAmount: money(x.deliveryAmount), withDelivery: x.withDelivery, sellerProducts: money(x.sellerProducts), answeredAt: new Date(), supportSince: null,
    }, who, needsAgreement ? 'refund_offered' : 'refund_approved', d.text ?? null);
    if (needsAgreement) return this.tell(c.o.userId, c.r, 'refund_offered', d.text);
    await this.afterYes(c, who, d.text);
  }
  async afterYes(c: Case, who: Who, text?: string) {
    if (c.r.sendBack) return this.tell(c.o.userId, c.r, 'send_back', text);
    await this.payBack(c, who);
  }
  async replace(c: Case, d: AnswerReturnDto, who: Who) {
    const sendBack = this.sendBack(c.r, d);
    await this.set(c.r, { status: S.Approved, outcome: O.Replace, fault: Fault.Seller, sendBack, needsAgreement: false, replacementSentAt: null, answeredAt: new Date(), supportSince: null, amount: '0', deliveryAmount: '0', withDelivery: false, sellerProducts: '0' }, who, 'replace', d.text ?? null);
    await this.tell(c.o.userId, c.r, sendBack ? 'send_back' : 'replace', d.text);
  }

  /** RET-04 and RET-08: the seller pays, except when it was the courier. Finance sends the money. */
  async payBack(c: Case, who: Who) {
    const { r, o, p } = c;
    const before = (await this.returns.ofParcel(p.id)).filter((x) => x.id !== r.id && x.status === S.Refunded && x.fault !== Fault.Courier).reduce((n, x) => n + cents(x.sellerProducts), 0);
    const refundId = await this.refunds.openForOrder(o.id, p.id, money(cents(r.amount) + cents(r.deliveryAmount)), r.number);
    if (r.fault !== Fault.Courier) await this.ledger.takeBack({ suborderId: p.id, returnId: r.id, storeId: p.storeId, number: r.number, products: cents(r.sellerProducts), delivery: r.withDelivery ? cents(p.deliveryCharge) : 0, commission: commissionPart(p, cents(r.sellerProducts), before) });
    await this.close(c, S.Refunded, O.Refund, who, 'refunded', { refundId });
    await this.tell(o.userId, r, 'refunded');
    await this.tell(c.ownerId, r, r.fault === Fault.Courier ? 'apepola_pays' : 'seller_pays');
  }
  async close(c: Case, status: S.Refunded | S.Closed, outcome: O, who: Who, step: string, more: Partial<ReturnRequest> = {}, text: string | null = null) {
    await this.set(c.r, { ...more, status, outcome, needsAgreement: false, supportSince: null, closedAt: new Date() }, who, step, text);
    await this.orders.returnClosed(c.p);
  }
  async toSupport(c: Case, who: Who, step: string, text: string | null = null, change: Partial<ReturnRequest> = {}) {
    await this.set(c.r, { ...change, supportSince: new Date() }, who, step, text);
    await this.tell(c.o.userId, c.r, 'with_support');
    if (who.as !== 'seller') await this.tell(c.ownerId, c.r, 'with_support');
    await this.notifications.notifyStaff('support', E.ReturnForSupport, { number: c.r.number });
  }
  tell(userId: string, r: ReturnRequest, step: string, text?: string | null) { return this.notifications.notify(userId, E.ReturnUpdate, { number: r.number, step, ...(text && { text }) }); }

  /** Files are saved first. If the change does not work, they are deleted again. */
  async withFiles<T>(files: SentFile[], work: (keys: string[]) => Promise<T>): Promise<T> {
    const keys: string[] = [];
    try {
      for (const f of files) keys.push(await this.storage.save('private', 'returns', f, 'document'));
      return await this.tx.run(() => work(keys));
    } catch (e) {
      for (const k of keys) await this.storage.remove('private', k);
      throw e;
    }
  }

  private sendBack(r: ReturnRequest, d: AnswerReturnDto) {
    if (d.sendBack && r.reason === ReturnReason.Missing) throw new UnprocessableEntityException({ code: 'NOTHING_TO_SEND', message: 'A missing product cannot be sent back.' });
    return !!d.sendBack;
  }
  notMine(by: string, c: Case) { if (by === c.o.userId || by === c.ownerId) throw new ForbiddenException({ code: 'OWN_RETURN', message: 'Someone else must decide about your own order or shop.' }); }
  missing() { return new NotFoundException({ code: 'RETURN_NOT_FOUND', message: 'This return does not exist.' }); }
  wrong(r: ReturnRequest) { return new ConflictException({ code: 'STATUS', message: 'This is not possible with the current status.', status: r.status }); }
}
