import { Injectable } from '@nestjs/common';
import { OrderStepsService } from '../../orders/services/order-steps.service.js';
import { OrdersService } from '../../orders/services/orders.service.js';
import { RefundsService } from '../../payments/services/refunds.service.js';
import { ReturnOutcome as O, ReturnStatus as S } from '../enums/returns.enums.js';
import type { ReturnRequest } from '../models/returns.models.js';
import { ReturnsRepository } from '../repository/returns.repository.js';

/** The customer, the shop and support see the same facts and the whole history. */
@Injectable()
export class ReturnViewsService {
  constructor(private readonly returns: ReturnsRepository, private readonly orders: OrdersService, private readonly steps: OrderStepsService, private readonly refunds: RefundsService) {}
  async many(rows: ReturnRequest[]) {
    const ids = rows.map((r) => r.id);
    const files = await this.returns.files(ids);
    const events = await this.returns.events(ids);
    const parcels = await this.orders.parcels([...new Set(rows.map((r) => r.suborderId))]);
    const shops = await this.steps.shops(parcels);
    const refunds = await this.refunds.states(rows.flatMap((r) => r.refundId ?? []));
    return rows.map((r) => {
      const p = parcels.find((x) => x.id === r.suborderId)!;
      const i = p.items.find((x) => x.id === r.orderItemId)!;
      return {
        id: r.id, number: r.number, status: r.status, outcome: r.outcome, waitingFor: this.next(r), createdAt: r.createdAt, answerBy: r.answerBy, closedAt: r.closedAt, parcel: { id: p.id, number: p.number }, shop: { name: shops.get(r.storeId)!.name, slug: shops.get(r.storeId)!.slug },
        item: { id: i.id, name: i.productName, optionName: i.optionName, unitPrice: i.unitPrice }, quantity: r.quantity, reason: r.reason, description: r.description, sendBack: r.sendBack, needsAgreement: r.needsAgreement, fault: r.fault,
        refund: r.outcome === O.Refund ? { products: r.amount, delivery: r.deliveryAmount, state: refunds.get(r.refundId ?? '') ?? null } : null, replacementSentAt: r.replacementSentAt,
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
