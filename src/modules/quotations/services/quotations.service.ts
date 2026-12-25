import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AccessService } from '../../b2b/services/access.service.js';
import { OffersService } from '../../b2b/services/offers.service.js';
import { ConversationStatus, MessageKind } from '../../chat/enums/chat.enums.js';
import { ChatService } from '../../chat/services/chat.service.js';
import { GeoService } from '../../geo/services/geo.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { colomboDay } from '../../products/services/availability.js';
import { cents, money } from '../../products/services/prices.js';
import { WholesaleOrdersService } from '../../wholesale-orders/services/wholesale-orders.service.js';
import type { InquiryDto, InquiryItemDto, QuotationDto, QuotationItemDto } from '../dtos/quotations.dto.js';
import { QuotationStatus as S } from '../enums/quotations.enums.js';
import type { Quotation } from '../models/quotations.models.js';
import { QuotationsRepository } from '../repository/quotations.repository.js';

/** From a question about the price to a wholesale order (B2B-10 to B2B-13). */
@Injectable()
export class QuotationsService {
  constructor(
    private readonly quotations: QuotationsRepository, private readonly chat: ChatService, private readonly orders: WholesaleOrdersService, private readonly access: AccessService,
    private readonly offers: OffersService, private readonly geo: GeoService, private readonly tx: TransactionService,
  ) {}

  /** The buyer asks for a price. It opens the chat, or continues it. */
  async ask(userId: string, d: InquiryDto) {
    const me = await this.access.mineActive(userId);
    if (me === d.supplierId) throw new BadRequestException({ code: 'OWN_BUSINESS', message: 'You cannot write to yourself.' });
    await this.access.mustReach(me, d.supplierId);
    await this.geo.checkDistrict(d.deliveryDistrictId);
    if (d.neededBy && d.neededBy < colomboDay(new Date())) throw new BadRequestException({ code: 'DATE_PAST', message: 'Choose a date in the future.' });
    const items = await this.named(d.supplierId, d.items, true);
    return this.tx.run(async () => {
      const c = await this.chat.open(me, d.supplierId, items[0].name);
      const inquiryId = await this.quotations.addInquiry(
        { conversationId: c.id, customisation: d.customisation ?? null, neededBy: d.neededBy ?? null, deliveryDistrictId: d.deliveryDistrictId, notes: d.notes ?? null },
        items.map((i) => ({ offerId: i.offerId ?? null, name: i.name, quantity: String(i.quantity), unit: i.unit, targetPrice: i.targetPrice?.toFixed(2) ?? null })));
      await this.chat.post(userId, me, c.id, MessageKind.Inquiry, { refId: inquiryId, status: ConversationStatus.NewInquiry, event: { name: E.NewInquiry, data: { item: items[0].name } } });
      return { conversationId: c.id, inquiryId };
    });
  }
  async inquiries(userId: string, conversationId: string) {
    await this.chat.seat(userId, conversationId);
    const rows = await this.quotations.inquiries(conversationId);
    const items = rows.length ? await this.quotations.inquiryItems(rows.map((r) => r.id)) : [];
    return rows.map(({ conversationId: _c, ...r }) => ({ ...r, items: items.filter((i) => i.inquiryId === r.id).map((i) => ({ offerId: i.offerId, name: i.name, quantity: Number(i.quantity), unit: i.unit, targetPrice: i.targetPrice })) }));
  }

  // ---- the supplier ----
  async quote(userId: string, conversationId: string, d: QuotationDto) {
    const { me, side } = await this.chat.seat(userId, conversationId);
    if (side !== 'supplier') throw new ForbiddenException({ code: 'ONLY_SUPPLIER', message: 'Only the supplier can send a quotation.' });
    if (d.validUntil < colomboDay(new Date())) throw new BadRequestException({ code: 'DATE_PAST', message: 'Choose a date in the future.' });
    if (d.inquiryId && !(await this.quotations.hasInquiry(d.inquiryId, conversationId))) throw new NotFoundException({ code: 'INQUIRY_NOT_FOUND', message: 'This inquiry is not in this conversation.' });
    const items = await this.named(me, d.items, false);
    const total = items.reduce((n, i) => n + Math.round(cents(i.unitPrice) * i.quantity), 0) + cents(d.deliveryCharge);
    if (total <= 0) throw new BadRequestException({ code: 'TOTAL_ZERO', message: 'The total must be more than zero.' });
    await this.tx.run(async () => {
      await this.chat.lock(conversationId);
      const q = await this.quotations.add(
        { conversationId, inquiryId: d.inquiryId ?? null, deliveryCharge: money(cents(d.deliveryCharge)), total: money(total), productionDays: d.productionDays, paymentTerms: d.paymentTerms, deliveryTerms: d.deliveryTerms, notes: d.notes ?? null, validUntil: d.validUntil, status: S.Open },
        items.map((i) => ({ offerId: i.offerId ?? null, name: i.name, quantity: String(i.quantity), unit: i.unit, unitPrice: i.unitPrice.toFixed(2) })));
      await this.chat.post(userId, me, conversationId, MessageKind.Quotation, { refId: q.id, status: ConversationStatus.Quoted, event: { name: E.NewQuotation, data: { number: q.number, total: q.total } } });
    });
    return this.list(userId, conversationId);
  }

  // ---- the buyer ----
  /** One quotation makes one order, also when the button is clicked twice (B2B-13). */
  async accept(userId: string, id: string) {
    return this.answer(userId, id, async (q, me, supplierId) => {
      if (q.status === S.Accepted) return { orderId: (await this.orders.ofQuotation(id))! };
      this.mustBeOpen(q);
      await this.quotations.update(id, { status: S.Accepted, answeredAt: new Date() });
      const items = (await this.quotations.items([id])).map((i) => ({ name: i.name, quantity: Number(i.quantity), unit: i.unit, unitPrice: i.unitPrice }));
      const order = await this.orders.create(userId, { quotationId: id, buyerId: me, supplierId, items, deliveryCharge: q.deliveryCharge, total: q.total, productionDays: q.productionDays, paymentTerms: q.paymentTerms, deliveryTerms: q.deliveryTerms, notes: q.notes });
      await this.chat.post(userId, me, q.conversationId, MessageKind.Order, { refId: order.id, text: order.number, status: ConversationStatus.Ordered, event: { name: E.QuotationAccepted, data: { number: q.number, order: order.number } } });
      return { orderId: order.id };
    });
  }
  /** Works also when no messages are possible any more, so the supplier does not wait. */
  async decline(userId: string, id: string, reason?: string) {
    return this.answer(userId, id, async (q, me, supplierId) => {
      this.mustBeOpen(q, false);
      await this.quotations.update(id, { status: S.Declined, answer: reason ?? null, answeredAt: new Date() });
      if (!(await this.access.stop(me, supplierId))) await this.chat.post(userId, me, q.conversationId, MessageKind.Answer, { refId: id, text: reason, status: ConversationStatus.Negotiating, event: { name: E.QuotationDeclined, data: { number: q.number } } });
      return this.list(userId, q.conversationId);
    });
  }
  async askChanges(userId: string, id: string, text: string) {
    return this.answer(userId, id, async (q, me) => {
      this.mustBeOpen(q);
      await this.quotations.update(id, { status: S.ChangesAsked, answer: text, answeredAt: new Date() });
      await this.chat.post(userId, me, q.conversationId, MessageKind.Answer, { refId: id, text, status: ConversationStatus.Negotiating, event: { name: E.QuotationChanges, data: { number: q.number } } });
      return this.list(userId, q.conversationId);
    });
  }

  async list(userId: string, conversationId: string) {
    await this.chat.seat(userId, conversationId);
    const rows = await this.quotations.of(conversationId);
    const items = rows.length ? await this.quotations.items(rows.map((r) => r.id)) : [];
    return rows.map(({ conversationId: _c, ...q }) => ({ ...q, isExpired: q.status === S.Open && this.expired(q), items: items.filter((i) => i.quotationId === q.id).map((i) => ({ offerId: i.offerId, name: i.name, quantity: Number(i.quantity), unit: i.unit, unitPrice: i.unitPrice })) }));
  }

  /** The conversation is locked first, so a new quotation and an answer never cross. */
  private async answer<T>(userId: string, id: string, work: (q: Quotation, me: string, supplierId: string) => Promise<T>) {
    const missing = () => new NotFoundException({ code: 'QUOTATION_NOT_FOUND', message: 'This quotation does not exist.' });
    const found = await this.quotations.one(id);
    if (!found) throw missing();
    const seat = await this.chat.seat(userId, found.conversationId).catch(() => { throw missing(); });
    if (seat.side !== 'buyer') throw new ForbiddenException({ code: 'ONLY_BUYER', message: 'Only the buyer can answer a quotation.' });
    return this.tx.run(async () => {
      await this.chat.lock(found.conversationId);
      return work((await this.quotations.one(id))!, seat.me, seat.other);
    });
  }
  private mustBeOpen(q: Quotation, notExpired = true) {
    if (q.status !== S.Open) throw new ConflictException({ code: 'STATUS', message: q.status === S.Replaced ? 'There is a newer quotation.' : 'This quotation is already answered.', status: q.status });
    if (notExpired && this.expired(q)) throw new ConflictException({ code: 'EXPIRED', message: 'This quotation is too old. Ask the supplier for a new one.' });
  }
  private expired(q: Pick<Quotation, 'validUntil'>) { return q.validUntil < colomboDay(new Date()); }
  private async named<T extends InquiryItemDto | QuotationItemDto>(supplierId: string, items: T[], onlyVisible: boolean) {
    const names = await this.offers.names(supplierId, items.flatMap((i) => i.offerId ?? []), onlyVisible);
    return items.map((i) => {
      const o = i.offerId ? names.get(i.offerId) : undefined;
      const [name, unit] = [i.name ?? o?.name, i.unit ?? o?.unit];
      if (!name || !unit) throw new BadRequestException({ code: 'NAME_NEEDED', message: 'Choose an offer, or write a name and a unit.' });
      return { ...i, name, unit };
    });
  }
}
