import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AccessService } from '../../b2b/services/access.service.js';
import { ChatService } from '../../chat/services/chat.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import type { WholesaleFilterDto } from '../dtos/wholesale-orders.dto.js';
import { WholesaleStatus as S } from '../enums/wholesale-orders.enums.js';
import type { WholesaleOrder } from '../models/wholesale-orders.models.js';
import { WholesaleOrdersRepository } from '../repository/wholesale-orders.repository.js';

export type NewWholesaleOrder = Pick<WholesaleOrder, 'quotationId' | 'buyerId' | 'supplierId' | 'items' | 'deliveryCharge' | 'total' | 'productionDays' | 'paymentTerms' | 'deliveryTerms' | 'notes'>;
/** The supplier goes one step at a time. */
const NEXT: Partial<Record<S, S>> = { [S.Confirmed]: S.InProduction, [S.InProduction]: S.Ready, [S.Ready]: S.Dispatched };

/** Records only. The businesses pay each other their own way (D12). No plan is needed to finish an order (B2B-03). */
@Injectable()
export class WholesaleOrdersService {
  constructor(private readonly orders: WholesaleOrdersRepository, private readonly access: AccessService, private readonly chat: ChatService, private readonly notifications: NotificationsService, private readonly tx: TransactionService) {}

  /** For an accepted quotation. Call it inside that transaction. */
  async create(userId: string, o: NewWholesaleOrder) {
    const order = await this.orders.add({ ...o, status: S.Confirmed });
    await this.orders.addEvent({ orderId: order.id, userId, status: S.Confirmed });
    return { id: order.id, number: order.number };
  }
  async ofQuotation(quotationId: string) { return (await this.orders.ofQuotation(quotationId))?.id ?? null; }

  async list(userId: string, f: WholesaleFilterDto) {
    const me = await this.access.mine(userId);
    const [rows, total] = await this.orders.list(me, f);
    return paged(await this.views(rows, me), total, f);
  }
  async one(userId: string, id: string) {
    const { me, o } = await this.need(userId, id);
    return (await this.views([o], me))[0];
  }
  next(userId: string, id: string) {
    return this.move(userId, id, (o, me) => {
      if (o.supplierId !== me) throw new ForbiddenException({ code: 'ONLY_SUPPLIER', message: 'Only the supplier can do this.' });
      return NEXT[o.status];
    });
  }
  /** Only the buyer. Also from "ready", when the buyer collects the products (B2B-14). */
  delivered(userId: string, id: string) {
    return this.move(userId, id, (o, me) => {
      if (o.buyerId !== me) throw new ForbiddenException({ code: 'ONLY_BUYER', message: 'Only the buyer can confirm this.' });
      return o.status === S.Ready || o.status === S.Dispatched ? S.Delivered : undefined;
    });
  }
  async need(userId: string, id: string) {
    const me = await this.access.mine(userId);
    const o = await this.orders.one(id);
    if (!o || ![o.buyerId, o.supplierId].includes(me)) throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'This wholesale order does not exist.' });
    return { me, o };
  }

  private async move(userId: string, id: string, to: (o: WholesaleOrder, me: string) => S | undefined) {
    const { me } = await this.need(userId, id);
    await this.tx.run(async () => {
      const o = (await this.orders.locked(id))!;
      const status = to(o, me);
      if (!status) throw new ConflictException({ code: 'STATUS', message: 'This is not possible with the current status.', status: o.status });
      await this.orders.update(id, { status });
      await this.orders.addEvent({ orderId: id, userId, status });
      const other = o.buyerId === me ? o.supplierId : o.buyerId;
      await this.notifications.notify(await this.access.ownerOf(other), E.WholesaleStatus, { number: o.number, status });
      await this.chat.tell([o.buyerId, o.supplierId], 'order', { orderId: id, status });
    });
    return this.one(userId, id);
  }
  private async views(rows: WholesaleOrder[], me: string) {
    const ids = rows.map((o) => o.id);
    const [events, reviews] = ids.length ? [await this.orders.eventsOf(ids), await this.orders.reviewsOf(ids)] : [[], []];
    const cards = await this.access.cards(rows.flatMap((o) => [o.buyerId, o.supplierId]));
    return rows.map((o) => {
      const buyer = o.buyerId === me;
      return {
        id: o.id, number: o.number, as: buyer ? 'buyer' : 'supplier', with: cards.get(buyer ? o.supplierId : o.buyerId), status: o.status, items: o.items, deliveryCharge: o.deliveryCharge, total: o.total, commission: '0.00',
        productionDays: o.productionDays, paymentTerms: o.paymentTerms, deliveryTerms: o.deliveryTerms, notes: o.notes, createdAt: o.createdAt, history: events.filter((e) => e.orderId === o.id).map((e) => ({ status: e.status, at: e.createdAt })),
        nextStep: buyer ? (o.status === S.Ready || o.status === S.Dispatched ? S.Delivered : null) : (NEXT[o.status] ?? null), canReview: o.status === S.Delivered && !reviews.some((r) => r.orderId === o.id && r.byBusinessId === me),
      };
    });
  }
}
