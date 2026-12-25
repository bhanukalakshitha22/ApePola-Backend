import { Injectable } from '@nestjs/common';
import { DeliveryMethod as M } from '../../delivery/enums/delivery-method.enum.js';
import { DeliveryService } from '../../delivery/services/delivery.service.js';
import { CatalogService } from '../../products/services/catalog.service.js';
import { StoresService } from '../../stores/services/stores.service.js';
import { UsersService } from '../../users/services/users.service.js';
import { SuborderStatus as S } from '../enums/orders.enums.js';
import type { FullOrder, Parcel } from '../repository/orders.repository.js';
import { canMove, HOURS_TO_ANSWER, later } from '../validators/order-rules.js';
import { OrderStepsService } from './order-steps.service.js';

/** What each person may see of an order (ORD-06, ORD-07). */
@Injectable()
export class OrderViewsService {
  constructor(private readonly steps: OrderStepsService, private readonly delivery: DeliveryService, private readonly stores: StoresService, private readonly catalog: CatalogService, private readonly users: UsersService) {}

  async forCustomer(orders: FullOrder[]) {
    const names = await this.names(orders.flatMap((o) => o.parcels));
    return orders.map((o) => ({
      ...this.head(o), gift: o.gift && { message: o.gift.message, hidePrices: o.gift.hidePrices },
      parcels: o.parcels.map((p) => ({
        ...this.parcel(p, names), productsDiscount: p.productsDiscount, deliveryDiscount: p.deliveryDiscount, refundDue: p.refundDue,
        // Only the buyer sees the code. For a gift, the buyer gives it to the receiver.
        code: [S.AwaitingPayment, S.Cancelled, S.Completed, S.Delivered].includes(p.status) ? null : p.delivery.code,
        // "now" before the seller accepts, "ask" after that (ORD-04).
        cancel: p.status === S.Placed ? 'now' : p.status !== S.AwaitingPayment && canMove(p.status, S.Cancelled) && !p.cancelRequestedAt ? 'ask' : null,
      })),
    }));
  }

  /** A seller sees only their own part, and never the code or the other shops. For a gift: the receiver, and the buyer's name. */
  async forSeller(orders: FullOrder[], storeId: string) {
    const mine = orders.map((o) => ({ o, p: o.parcels.find((p) => p.storeId === storeId)! }));
    const names = await this.names(mine.map((x) => x.p));
    const views = [];
    for (const { o, p } of mine) {
      const pickup = p.delivery.method === M.Pickup;
      views.push({
        ...this.parcel(p, names), orderNumber: o.number, placedAt: p.placedAt, answerBefore: p.status === S.Placed ? later(p.placedAt!, HOURS_TO_ANSWER) : null,
        customer: { name: o.receiverName, phone: o.receiverPhone, line: pickup ? null : o.addressLine, town: pickup ? null : o.town, districtId: pickup ? null : o.districtId },
        gift: o.gift && { buyerName: (await this.users.find(o.userId))!.name, message: o.gift.message, hidePrices: o.gift.hidePrices },
        note: o.note, commissionRate: p.commissionRate, commission: p.commission, earnings: this.steps.earnings(p),
      });
    }
    return views;
  }

  async forStaff(orders: FullOrder[]) {
    const names = await this.names(orders.flatMap((o) => o.parcels));
    const views = [];
    for (const o of orders) {
      const buyer = (await this.users.find(o.userId))!;
      views.push({
        ...this.head(o), buyer: { id: buyer.id, name: buyer.name, email: buyer.email, phone: buyer.phone }, gift: o.gift && { message: o.gift.message, hidePrices: o.gift.hidePrices },
        parcels: o.parcels.map((p) => ({ ...this.parcel(p, names), productsDiscount: p.productsDiscount, deliveryDiscount: p.deliveryDiscount, commissionRate: p.commissionRate, commission: p.commission, refundDue: p.refundDue })),
      });
    }
    return views;
  }

  private head(o: FullOrder) {
    const cancelled = o.parcels.every((p) => p.status === S.Cancelled);
    return {
      id: o.id, number: o.number, createdAt: o.createdAt, payment: { method: o.paymentMethod, status: o.paidAt ? 'paid' : cancelled ? 'cancelled' : o.payBefore ? 'waiting' : 'checking', payBefore: o.payBefore, paidAt: o.paidAt },
      productsTotal: o.productsTotal, deliveryTotal: o.deliveryTotal, discount: o.discount, total: o.total, note: o.note, receiver: { name: o.receiverName, phone: o.receiverPhone, line: o.addressLine, town: o.town, districtId: o.districtId },
    };
  }
  private parcel(p: Parcel, n: Awaited<ReturnType<OrderViewsService['names']>>) {
    const d = p.delivery;
    return {
      id: p.id, number: p.number, status: p.status, store: { id: p.storeId, name: n.shops.get(p.storeId)!.name, slug: n.shops.get(p.storeId)!.slug }, productsTotal: p.productsTotal, deliveryCharge: p.deliveryCharge,
      items: p.items.map((i) => ({ id: i.id, productId: i.productId, slug: n.pictures.get(i.productId)?.slug ?? null, imageUrl: n.pictures.get(i.productId)?.imageUrl ?? null, name: i.productName, optionName: i.optionName, unit: i.unit, quantity: i.quantity, normalPrice: i.normalPrice, unitPrice: i.unitPrice, lineTotal: i.lineTotal })),
      isCustom: p.prepareDays !== null, openReturns: p.openReturns, readyBy: p.readyBy, deliveredAt: p.deliveredAt, returnUntil: p.returnUntil, cancelRequest: p.cancelRequestedAt && { at: p.cancelRequestedAt, reason: p.cancelRequestReason },
      delivery: { method: d.method, courier: n.couriers.get(d.courierId ?? '') ?? null, pickup: n.places.get(d.pickupLocationId ?? '') ?? null, time: d.timeText, trackingNumber: d.trackingNumber, failedAttempts: d.failedAttempts, proof: d.proofType, receivedBy: d.receivedBy },
      history: p.events.map((e) => ({ status: e.status, reason: e.reason, at: e.createdAt })),
    };
  }
  async names(parcels: Parcel[]) {
    const shops = await this.steps.shops(parcels);
    const couriers = new Map((await this.delivery.couriers(true)).map((c) => [c.id, c.name]));
    const places = new Map((await this.stores.pickupPlaces(parcels.flatMap((p) => p.delivery.pickupLocationId ?? []))).map((x) => [x.id, x]));
    const pictures = await this.catalog.pictures([...new Set(parcels.flatMap((p) => p.items.map((i) => i.productId)))]);
    return { shops, couriers, places, pictures };
  }
}
