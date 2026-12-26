import { randomInt, randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { type PageDto, paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { StorageService } from '../../../services/storage/storage.service.js';
import { CartService } from '../../cart/services/cart.service.js';
import { type Quote, QuoteService } from '../../cart/services/quote.service.js';
import { CommissionsService } from '../../commissions/services/commissions.service.js';
import { DeliveryMethod } from '../../delivery/enums/delivery-method.enum.js';
import { GeoService } from '../../geo/services/geo.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { colomboDay } from '../../products/services/availability.js';
import { cents, money } from '../../products/services/prices.js';
import { StockService } from '../../products/services/stock.service.js';
import { PromotionsService } from '../../promotions/services/promotions.service.js';
import { AddressesService } from '../../users/services/addresses.service.js';
import { UsersService } from '../../users/services/users.service.js';
import type { OrderFilterDto, PlaceOrderDto, StaffOrderFilterDto } from '../dtos/orders.dto.js';
import { AutoReason, PaymentMethod, SuborderStatus as S } from '../enums/orders.enums.js';
import { OrdersRepository } from '../repository/orders.repository.js';
import { canMove, checkMove, letter, MAX_UNPAID_ORDERS, payBefore } from '../validators/order-rules.js';
import { colomboTime, OrderStepsService } from './order-steps.service.js';
import { OrderViewsService } from './order-views.service.js';

export type CustomOrder = {
  productId: string; variantId: string; storeId: string; name: Record<string, string>; unit: string; quantity: number; unitPrice: string; prepareDays: number; isFresh: boolean; paymentMethod: PaymentMethod; note: string | null;
  to: { receiverName: string; receiverPhone: string; addressLine: string; town: string; districtId: number }; delivery: { method: DeliveryMethod; courierId: string | null; pickupLocationId: string | null; charge: string; time: string | null };
};
/** What a customer does with orders. */
@Injectable()
export class OrdersService {
  constructor(
    private readonly orders: OrdersRepository, private readonly steps: OrderStepsService, private readonly views: OrderViewsService, private readonly cart: CartService, private readonly quotes: QuoteService,
    private readonly stock: StockService, private readonly promotions: PromotionsService, private readonly commissions: CommissionsService, private readonly addresses: AddressesService, private readonly users: UsersService,
    private readonly geo: GeoService, private readonly notifications: NotificationsService, private readonly storage: StorageService, private readonly tx: TransactionService,
  ) {}

  /** Checks everything again and saves the order, all in one transaction (CHK-04, CHK-07, ORD-01, QLT-07). */
  async place(userId: string, dto: PlaceOrderDto) {
    const number = await this.tx.run(async () => {
      await this.tx.lock(`orders:${userId}`);
      const same = await this.orders.byKey(userId, dto.requestKey);
      if (same) return same.number;
      if ((await this.orders.unpaid(userId)) >= MAX_UNPAID_ORDERS) throw this.tooMany();
      const to = await this.receiver(userId, dto);
      if (dto.promoCode) await this.promotions.lock(dto.promoCode);
      const lines = await this.cart.lines(userId);
      if (!lines.length) throw new BadRequestException({ code: 'CART_EMPTY', message: 'Your cart is empty.' });
      await this.stock.freeze(lines.map((l) => l.variantId));
      const quote = await this.quotes.quote(userId, lines, { districtId: to.districtId ?? undefined, promoCode: dto.promoCode, delivery: dto.delivery });
      this.check(quote, dto, to.districtId);
      const shops = await this.steps.shops(quote.parcels.map((p) => ({ storeId: p.store.id })));
      if ([...shops.values()].some((s) => s.ownerId === userId)) throw new ForbiddenException({ code: 'OWN_SHOP', message: 'You cannot order from your own shop.' });
      if (!(await this.stock.reserve(quote.parcels.flatMap((p) => p.items)))) throw this.changed(quote);

      const now = new Date();
      const order = await this.orders.add({
        requestKey: dto.requestKey, userId, promoCodeId: quote.promo?.id ?? null, ...to, note: dto.note || null, productsTotal: quote.productsTotal, deliveryTotal: quote.deliveryTotal, discount: quote.discount, total: quote.total,
        paymentMethod: dto.paymentMethod, payBefore: payBefore(dto.paymentMethod, now), createdAt: now,
      });
      if (dto.gift) await this.orders.addGift({ orderId: order.id, message: dto.gift.message || null, hidePrices: dto.gift.hidePrices });
      if (quote.promo?.id) await this.promotions.use(quote.promo.id, order.id, userId);
      for (const [i, p] of quote.parcels.entries()) await this.addParcel(order, letter(i), p);
      await this.cart.remove(userId, lines.map((l) => l.variantId));
      // A code can pay for everything. Then there is nothing to wait for.
      if (cents(order.total) === 0) await this.steps.change(order.id, (o) => this.steps.pay(o, now));
      else await this.notifications.notify(userId, E.OrderPlaced, { number: order.number, total: order.total, before: colomboTime(order.payBefore!) });
      return order.number;
    });
    return this.one(userId, number);
  }

  /** Called by the payments module when the money is confirmed. "late" means: the order was cancelled before, so finance must give the money back (PAY-05). */
  markPaid(orderId: string, at = new Date()): Promise<'paid' | 'already' | 'late'> {
    return this.steps.change(orderId, async (o) => {
      if (o.paidAt) return 'already';
      if (!o.parcels.every((p) => p.status === S.AwaitingPayment)) return 'late';
      await this.steps.pay(o, at);
      return 'paid';
    });
  }

  /** An accepted offer (CUS-06, CUS-07). The prices are agreed, so nothing is calculated again except the commission. Call it inside a transaction. */
  async placeCustom(userId: string, c: CustomOrder) {
    if ((await this.orders.unpaid(userId)) >= MAX_UNPAID_ORDERS) throw this.tooMany();
    const now = new Date();
    const products = cents(c.unitPrice) * c.quantity;
    const total = products + cents(c.delivery.charge);
    const { rate, amount } = await this.commissions.of(c.storeId, products);
    const order = await this.orders.add({
      requestKey: randomUUID(), userId, promoCodeId: null, ...c.to, note: c.note, productsTotal: money(products), deliveryTotal: money(cents(c.delivery.charge)), discount: '0.00', total: money(total),
      paymentMethod: c.paymentMethod, payBefore: payBefore(c.paymentMethod, now), createdAt: now,
    });
    const id = await this.orders.addParcel(
      { number: `${order.number}-A`, orderId: order.id, storeId: c.storeId, status: S.AwaitingPayment, productsTotal: money(products), productsDiscount: '0.00', deliveryCharge: money(cents(c.delivery.charge)), deliveryDiscount: '0.00', commissionRate: rate, commission: money(amount), readyBy: colomboDay(new Date(now.getTime() + c.prepareDays * 86_400_000)), prepareDays: c.prepareDays },
      // It never touches the normal stock of the product (CUS-10).
      [{ productId: c.productId, variantId: c.variantId, productName: c.name, optionName: null, unit: c.unit, quantity: c.quantity, normalPrice: money(cents(c.unitPrice)), unitPrice: money(cents(c.unitPrice)), lineTotal: money(products), holdsStock: false, isFresh: c.isFresh }],
      { method: c.delivery.method, courierId: c.delivery.courierId, pickupLocationId: c.delivery.pickupLocationId, timeText: c.delivery.time, code: String(randomInt(1000, 10_000)) });
    await this.orders.addEvent({ suborderId: id, status: S.AwaitingPayment });
    await this.notifications.notify(userId, E.OrderPlaced, { number: order.number, total: order.total, before: colomboTime(order.payBefore!) });
    return { id: order.id, number: order.number };
  }
  /** Is this order still good: waiting for payment, or paid? */
  async state(orderId: string): Promise<{ number: string; state: 'open' | 'paid' | 'cancelled' }> {
    const [o] = await this.orders.full([(await this.orders.byId(orderId))!]);
    return { number: o.number, state: o.paidAt ? 'paid' : o.parcels.some((p) => p.status === S.Cancelled) ? 'cancelled' : 'open' };
  }
  async parcels(ids: string[]) {
    const orders = await this.orders.full(await this.orders.ofParcels(ids));
    return orders.flatMap((o) => o.parcels).filter((p) => ids.includes(p.id));
  }
  /** One parcel, for the buyer or the seller of it. Everyone else sees "not found". For reviews, returns and support. */
  async parcelOf(userId: string, parcelId: string) {
    const s = await this.orders.parcel(parcelId);
    if (!s) throw this.missing();
    const [o] = await this.orders.full([(await this.orders.byId(s.orderId))!]);
    const p = o.parcels.find((x) => x.id === parcelId)!;
    if (o.userId === userId) return { o, p, side: 'customer' as const };
    if (p.placedAt && (await this.steps.shops([p])).get(p.storeId)!.ownerId === userId) return { o, p, side: 'seller' as const };
    throw this.missing();
  }

  // ---- for the checkout module ----
  async numberOf(orderId: string) { return (await this.orders.byId(orderId))!.number; }
  async parcelNumber(id: string) { return (await this.orders.parcel(id))!.number; }
  async briefOf(orderId: string) {
    const [o] = await this.orders.full([(await this.orders.byId(orderId))!]);
    return { orderNumber: o.number, orderCancelled: o.parcels.every((p) => p.status === S.Cancelled) };
  }
  /** The customer can still pay, and may change the method (PAY-04). */
  startPaying(userId: string, number: string, method: `${PaymentMethod}`) {
    return this.tx.run(async () => {
      const { id } = await this.need(userId, number);
      return this.steps.change(id, async (o) => {
        const no = (code: string, message: string) => new ConflictException({ code, message });
        if (o.paidAt) throw no('ALREADY_PAID', 'This order is paid.');
        if (o.parcels.some((p) => p.status !== S.AwaitingPayment)) throw no('ORDER_CANCELLED', 'This order is cancelled. Please order again.');
        if (!o.payBefore) throw no('SLIP_CHECKING', 'We are checking your bank slip.');
        const now = new Date();
        if (o.payBefore <= now) throw no('TOO_LATE', 'The time to pay is over. Please order again.');
        let payUntil = o.payBefore;
        // 24 hours after the order for a bank slip. Going back to online payment leaves 30 minutes at most (4.3).
        if (method === PaymentMethod.Bank && o.paymentMethod !== PaymentMethod.Bank) payUntil = payBefore(method, o.createdAt);
        if (method !== PaymentMethod.Bank && o.paymentMethod === PaymentMethod.Bank) payUntil = new Date(Math.min(+payUntil, +payBefore(method, now)));
        await this.orders.update(id, { paymentMethod: method as PaymentMethod, payBefore: payUntil });
        return { id, number: o.number, total: o.total, payBefore: payUntil };
      });
    });
  }
  /** A slip is here, so the clock stops until finance decides. */
  async waitForCheck(orderId: string) { await this.orders.update(orderId, { payBefore: null }); }
  slipRefused(orderId: string) {
    return this.steps.change(orderId, async (o) => {
      if (o.parcels.every((p) => p.status === S.AwaitingPayment)) await this.orders.update(orderId, { payBefore: payBefore(PaymentMethod.Bank, new Date()) });
      return o.number;
    });
  }

  async list(userId: string, p: PageDto) {
    const [rows, total] = await this.orders.ofUser(userId, (p.page - 1) * p.size, p.size);
    return paged(await this.views.forCustomer(await this.orders.full(rows)), total, p);
  }
  async one(userId: string, number: string) { return (await this.views.forCustomer([await this.need(userId, number)]))[0]; }
  async need(userId: string, number: string) {
    const o = await this.orders.byNumber(number, userId);
    if (!o) throw this.missing();
    return (await this.orders.full([o]))[0];
  }

  /** Before payment. After that, each parcel is cancelled alone. */
  async cancelOrder(userId: string, number: string) {
    const { id } = await this.need(userId, number);
    await this.steps.change(id, async (o) => {
      if (o.paidAt) throw new ConflictException({ code: 'ALREADY_PAID', message: 'This order is paid. Cancel the parcels one by one.' });
      for (const p of o.parcels) checkMove(p.status, S.Cancelled);
      await this.steps.cancelUnpaid(o, userId, AutoReason.ByCustomer);
    });
    return this.one(userId, number);
  }
  /** At once until the seller accepts. After that the seller must agree (ORD-04). */
  async cancelParcel(userId: string, number: string, parcelId: string, reason: string) {
    const { id } = await this.need(userId, number);
    await this.steps.change(id, async (o) => {
      const p = o.parcels.find((x) => x.id === parcelId);
      if (!p) throw this.missing();
      if (!o.paidAt) throw new ConflictException({ code: 'NOT_PAID_YET', message: 'This order is not paid yet. Cancel the whole order.' });
      if (p.status === S.Placed) return this.steps.cancelPaid(o, p, userId, AutoReason.ByCustomer);
      if (!canMove(p.status, S.Cancelled)) checkMove(p.status, S.Cancelled);
      if (p.cancelRequestedAt) throw new ConflictException({ code: 'ALREADY_ASKED', message: 'You already asked the shop.' });
      await this.orders.updateParcel(p.id, { cancelRequestedAt: new Date(), cancelRequestReason: reason });
      await this.notifications.notify((await this.steps.shops([p])).get(p.storeId)!.ownerId, E.CancelAsked, { number: p.number, reason });
    });
    return this.one(userId, number);
  }
  async proof(userId: string, number: string, parcelId: string) {
    const key = (await this.need(userId, number)).parcels.find((p) => p.id === parcelId)?.delivery.proofFileKey;
    if (!key) throw new NotFoundException({ code: 'NO_PHOTO', message: 'There is no photo.' });
    return this.storage.privateLink(key);
  }

  // ---- staff ----
  async search(f: StaffOrderFilterDto) { const [rows, total] = await this.orders.all(f); return paged(await this.views.forStaff(await this.orders.full(rows)), total, f); }
  async forStaff(number: string) {
    const o = await this.orders.byNumber(number);
    if (!o) throw this.missing();
    return (await this.views.forStaff(await this.orders.full([o])))[0];
  }

  // ---- helpers ----
  /** One address for the whole order (CHK-09). It is copied, so a later change does not touch old orders. */
  private async receiver(userId: string, { gift, addressId }: PlaceOrderDto) {
    if (gift && addressId) throw new BadRequestException({ code: 'ONE_ADDRESS', message: 'Choose a saved address or a gift address, not both.' });
    if (gift) { await this.geo.checkDistrict(gift.districtId); return { receiverName: gift.name, receiverPhone: gift.phone, addressLine: gift.line, town: gift.town, districtId: gift.districtId }; }
    if (addressId) { const a = await this.addresses.one(userId, addressId); return { receiverName: a.receiverName, receiverPhone: a.phone, addressLine: a.line, town: a.town, districtId: a.districtId }; }
    const me = (await this.users.find(userId))!;
    return { receiverName: me.name, receiverPhone: me.phone, addressLine: null, town: null, districtId: null };
  }
  private check(q: Quote, dto: PlaceOrderDto, districtId: number | null) {
    if (!districtId && q.parcels.some((p) => p.problem === 'ADDRESS_NEEDED')) throw new BadRequestException({ code: 'ADDRESS_NEEDED', message: 'Choose a delivery address.' });
    if (!q.canOrder || q.version !== dto.version) throw this.changed(q);
    if (cents(q.total) > 1_000_000_000) throw new UnprocessableEntityException({ code: 'ORDER_TOO_LARGE', message: 'One order can be up to Rs. 10,000,000.' });
  }
  /** The website shows the new prices and the customer confirms again. */
  private changed(quote: Quote) { return new ConflictException({ code: 'CART_CHANGED', message: 'Something in your cart changed. Please check it and confirm again.', quote }); }
  private tooMany() { return new ConflictException({ code: 'TOO_MANY_UNPAID', message: `Please pay or cancel your other orders first. You can have ${MAX_UNPAID_ORDERS} unpaid orders.` }); }
  private missing() { return new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'This order does not exist.' }); }

  private async addParcel(order: { id: string; number: string }, name: string, p: Quote['parcels'][number]) {
    const { rate, amount } = await this.commissions.of(p.store.id, cents(p.productsTotal));
    const d = p.delivery!;
    const id = await this.orders.addParcel(
      { number: `${order.number}-${name}`, orderId: order.id, storeId: p.store.id, status: S.AwaitingPayment, productsTotal: p.productsTotal, productsDiscount: p.productsDiscount, deliveryCharge: p.deliveryCharge, deliveryDiscount: p.deliveryDiscount, commissionRate: rate, commission: money(amount), readyBy: p.readyDate! },
      p.items.map((i) => ({ productId: i.productId, variantId: i.variantId, productName: i.name, optionName: i.optionName, unit: i.unit, quantity: i.quantity, normalPrice: i.normalPrice, unitPrice: i.unitPrice, lineTotal: i.lineTotal, holdsStock: i.holdsStock, isFresh: i.isFresh })),
      { method: d.method, courierId: d.courierId, pickupLocationId: d.method === DeliveryMethod.Pickup ? d.pickup!.id : null, timeText: d.time, code: String(randomInt(1000, 10_000)) });
    await this.orders.addEvent({ suborderId: id, status: S.AwaitingPayment });
  }
}
