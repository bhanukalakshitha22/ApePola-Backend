import { Injectable, NotFoundException } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { RefundsService } from '../../payments/services/refunds.service.js';
import { colomboDay } from '../../products/services/availability.js';
import { cents, money } from '../../products/services/prices.js';
import { StockService } from '../../products/services/stock.service.js';
import { PromotionsService } from '../../promotions/services/promotions.service.js';
import { ApplicationsService } from '../../sellers/services/applications.service.js';
import { LedgerService } from '../../settlements/services/ledger.service.js';
import { StoresService } from '../../stores/services/stores.service.js';
import { AutoReason, SuborderStatus as S } from '../enums/orders.enums.js';
import type { Suborder } from '../models/orders.models.js';
import { type FullOrder, OrdersRepository, type Parcel } from '../repository/orders.repository.js';
import { checkMove, HOURS_TO_ANSWER, later, refundOf } from '../validators/order-rules.js';

/** Date and time in Sri Lanka, for messages (QLT-08). */
export const colomboTime = (d: Date) => new Date(d.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ');

/** The steps that customers, sellers and the clock share. The order must be locked first. */
@Injectable()
export class OrderStepsService {
  constructor(
    private readonly orders: OrdersRepository, private readonly stock: StockService, private readonly stores: StoresService, private readonly sellers: ApplicationsService,
    private readonly promotions: PromotionsService, private readonly refunds: RefundsService, private readonly ledger: LedgerService, private readonly notifications: NotificationsService, private readonly tx: TransactionService,
  ) {}

  /** One change at a time for each order, saved completely or not at all (QLT-07). */
  change<T>(orderId: string, work: (o: FullOrder) => Promise<T>) {
    return this.tx.run(async () => {
      const o = await this.orders.locked(orderId);
      if (!o) throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'This order does not exist.' });
      return work(o);
    });
  }
  async changeParcel<T>(suborderId: string, work: (o: FullOrder, p: Parcel) => Promise<T>) {
    const s = await this.orders.parcel(suborderId);
    return this.change(s?.orderId ?? suborderId, (o) => work(o, o.parcels.find((p) => p.id === suborderId)!));
  }

  /** Every status change goes through here (ORD-05). */
  async move(p: Parcel, status: S, userId: string | null, reason: string | null = null, extra: Partial<Suborder> = {}) {
    checkMove(p.status, status);
    await this.orders.updateParcel(p.id, { ...extra, status });
    await this.orders.addEvent({ suborderId: p.id, userId, status, reason });
    p.status = status;
  }

  /** The reservation becomes a sale, and the sellers get their orders. */
  async pay(o: FullOrder, at: Date) {
    const shops = await this.shops(o.parcels);
    await this.stock.sell(o.parcels.flatMap((p) => p.items.map((i) => ({ ...i, name: i.productName.en ?? Object.values(i.productName)[0], suborder: p, ownerId: shops.get(p.storeId)!.ownerId }))));
    await this.orders.update(o.id, { paidAt: at, payBefore: null });
    for (const p of o.parcels) {
      await this.move(p, S.Placed, null, null, { placedAt: at });
      if (p.prepareDays !== null) {
        await this.orders.updateParcel(p.id, { readyBy: colomboDay(new Date(at.getTime() + p.prepareDays * 86_400_000)) });
        await this.move(p, S.Preparing, null);
        await this.notifications.notify(shops.get(p.storeId)!.ownerId, E.CustomPaid, { number: p.number, total: p.productsTotal }, true);
      } else await this.notifications.notify(shops.get(p.storeId)!.ownerId, E.NewOrder, { number: p.number, total: p.productsTotal, before: colomboTime(later(at, HOURS_TO_ANSWER)) }, true);
    }
    await this.notifications.notify(o.userId, E.OrderPaid, { number: o.number, total: o.total });
  }

  /** The whole order, before it is paid. */
  async cancelUnpaid(o: FullOrder, userId: string | null, reason: AutoReason) {
    await this.stock.release(o.parcels.flatMap((p) => p.items));
    for (const p of o.parcels) await this.move(p, S.Cancelled, userId, reason);
    await this.orders.update(o.id, { payBefore: null });
    await this.promotions.release(o.id);
    if (!userId) await this.notifications.notify(o.userId, E.OrderCancelled, { number: o.number, reason });
  }

  /** One paid parcel. The other shops continue (ORD-03). */
  async cancelPaid(o: FullOrder, p: Parcel, userId: string | null, reason: string) {
    const tried = p.delivery.failedAttempts > 0;
    const refund = money(refundOf(p, tried));
    await this.move(p, S.Cancelled, userId, reason, { refundDue: refund });
    await this.stock.giveBack(p.items, p);
    await this.refunds.openForOrder(o.id, p.id, refund, reason);
    if (tried && cents(p.deliveryCharge)) {
      // The seller really tried to deliver, so the delivery charge is theirs (D6, DEL-08).
      await this.earn(o, p, new Date(), true);
      await this.ledger.end(p.id);
    }
    if (o.parcels.every((x) => x.status === S.Cancelled)) await this.promotions.release(o.id);
    const shop = (await this.shops([p])).get(p.storeId)!;
    await this.notifications.notify(o.userId, E.ParcelCancelled, { number: p.number, shop: shop.name, reason, refund });
    if (userId !== shop.ownerId) await this.notifications.notify(shop.ownerId, E.SaleCancelled, { number: p.number, reason });
  }

  /** The seller's money, on hold until the return period ends. `onlyDelivery` is for a parcel that nobody received. */
  async earn(o: FullOrder, p: Parcel, until: Date, onlyDelivery = false) {
    const paid = (x: Parcel) => refundOf(x, false);
    await this.ledger.earn({
      suborderId: p.id, number: p.number, storeId: p.storeId, orderId: o.id, delivery: cents(p.deliveryCharge), products: onlyDelivery ? 0 : cents(p.productsTotal), commission: onlyDelivery ? 0 : cents(p.commission), until,
      paidBefore: o.parcels.slice(0, o.parcels.findIndex((x) => x.id === p.id)).reduce((n, x) => n + paid(x), 0), paidPart: onlyDelivery ? cents(p.deliveryCharge) - cents(p.deliveryDiscount) : paid(p), paidTotal: cents(o.total),
    });
  }
  /** While a return is open, the parcel is not completed and the seller's money waits. */
  async returnOpened(p: { id: string }) { await this.orders.addOpenReturn(p.id, 1); }
  async returnClosed(p: { id: string }) { await this.orders.addOpenReturn(p.id, -1); }
  /** The return period is over (4.2, D3). */
  async complete(p: Parcel) {
    await this.move(p, S.Completed, null);
    await this.ledger.end(p.id);
  }

  async tell(o: FullOrder, p: Parcel, event: E, data: Record<string, string> = {}, sms = false) {
    const shop = (await this.shops([p])).get(p.storeId)!;
    await this.notifications.notify(o.userId, event, { number: p.number, shop: shop.name, ...data }, sms);
  }
  async shops(parcels: { storeId: string }[]) {
    const map = new Map<string, { name: string; slug: string | null; ownerId: string }>();
    for (const s of await this.stores.names([...new Set(parcels.map((p) => p.storeId))])) map.set(s.id, { name: s.name, slug: s.slug, ownerId: await this.sellers.ownerOf(s.businessId) });
    return map;
  }
  /** What the seller earns, before the payment company's fee (4.4). */
  earnings(s: Pick<Suborder, 'productsTotal' | 'deliveryCharge' | 'commission'>) { return money(cents(s.productsTotal) + cents(s.deliveryCharge) - cents(s.commission)); }
}
