import { Injectable } from '@nestjs/common';
import { OrderStepsService } from '../../orders/services/order-steps.service.js';
import { OrdersService } from '../../orders/services/orders.service.js';
import { RefundsService } from '../../payments/services/refunds.service.js';
import { money } from '../../products/services/prices.js';
import { StoresService } from '../../stores/services/stores.service.js';
import { UsersService } from '../../users/services/users.service.js';
import { ReturnOutcome as O, ReturnStatus as S } from '../enums/returns.enums.js';
import type { ReturnRequest } from '../models/returns.models.js';
import { ReturnsRepository } from '../repository/returns.repository.js';
import { refundParts } from '../validators/return-rules.js';

/** The customer, the shop and support see the same facts and the whole history. */
@Injectable()
export class ReturnViewsService {
  constructor(private readonly returns: ReturnsRepository, private readonly orders: OrdersService, private readonly steps: OrderStepsService, private readonly refunds: RefundsService, private readonly stores: StoresService, private readonly users: UsersService) {}
  /** Only for staff, who may need to call them. */
  async people(r: ReturnRequest) {
    const contact = async (id: string) => { const u = (await this.users.find(id))!; return { name: u.name, phone: u.phone, email: u.email }; };
    return { customer: await contact(r.userId), seller: await contact((await this.steps.shops([r])).get(r.storeId)!.ownerId) };
  }
  async many(rows: ReturnRequest[]) {
    const ids = rows.map((r) => r.id);
    const files = await this.returns.files(ids);
    const events = await this.returns.events(ids);
    const parcels = await this.orders.parcels([...new Set(rows.map((r) => r.suborderId))]);
    const shops = await this.steps.shops(parcels);
    const refunds = await this.refunds.states(rows.flatMap((r) => r.refundId ?? []));
    const others = await this.returns.ofParcels([...new Set(rows.map((r) => r.suborderId))]);
    const places = await this.stores.pickupLocations([...new Set(rows.filter((r) => r.sendBack).map((r) => r.storeId))]);
    return rows.map((r) => {
      const p = parcels.find((x) => x.id === r.suborderId)!;
      const i = p.items.find((x) => x.id === r.orderItemId)!;
      const earlier = others.filter((x) => x.suborderId === r.suborderId && x.id !== r.id && x.outcome === O.Refund);
      const most = refundParts(p, i, r.quantity, earlier, { withDelivery: true });
      const place = r.sendBack ? places.find((x) => x.storeId === r.storeId) : null;
      return {
        id: r.id, number: r.number, status: r.status, outcome: r.outcome, waitingFor: this.next(r), createdAt: r.createdAt, answerBy: r.answerBy, closedAt: r.closedAt, parcel: { id: p.id, number: p.number, method: p.delivery.method }, shop: { name: shops.get(r.storeId)!.name, slug: shops.get(r.storeId)!.slug },
        item: { id: i.id, name: i.productName, optionName: i.optionName, unitPrice: i.unitPrice }, quantity: r.quantity, reason: r.reason, description: r.description, sendBack: r.sendBack, needsAgreement: r.needsAgreement, fault: r.fault,
        refund: r.outcome === O.Refund ? { products: r.amount, delivery: r.deliveryAmount, state: refunds.get(r.refundId ?? '') ?? null } : null, replacementSentAt: r.replacementSentAt,
        /** The highest amounts that the shop or support can give back now. */
        most: { products: money(most.most), delivery: money(most.deliveryAmount) }, sendBackTo: place ? { name: place.name, address: place.address, districtId: place.districtId } : null,
        files: files.filter((f) => f.returnId === r.id).map((f) => ({ id: f.id, from: f.bySeller ? 'seller' : 'customer' })),
        history: events.filter((e) => e.returnId === r.id).map((e) => ({ by: e.byWhom, step: e.step, text: e.text, at: e.createdAt })),
      };
    });
  }
  private next(r: ReturnRequest) {
    if (r.closedAt) return null;
    if (r.supportSince) return 'support';
    return r.needsAgreement || r.replacementSentAt || (r.status === S.Approved && r.sendBack) ? 'customer' : 'seller';
  }
}
