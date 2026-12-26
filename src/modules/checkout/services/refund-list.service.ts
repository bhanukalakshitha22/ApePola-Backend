import { Injectable } from '@nestjs/common';
import { OrdersService } from '../../orders/services/orders.service.js';
import type { RefundFilterDto } from '../../payments/dtos/payments.dto.js';
import { RefundsService } from '../../payments/services/refunds.service.js';
import { UsersService } from '../../users/services/users.service.js';

/** The refunds for finance, with the names and order numbers from the other modules. */
@Injectable()
export class RefundListService {
  constructor(private readonly refunds: RefundsService, private readonly orders: OrdersService, private readonly users: UsersService) {}
  async list(f: RefundFilterDto) {
    const page = await this.refunds.list(f);
    const items = [];
    for (const r of page.items) {
      const buyer = (await this.users.find(r.userId))!;
      items.push({
        ...r, customer: { name: buyer.name, phone: buyer.phone }, handler: (r.handledBy && (await this.users.find(r.handledBy))?.name) || null,
        orderNumber: r.payment.orderId && (await this.orders.numberOf(r.payment.orderId)), parcelNumber: r.suborderId && (await this.orders.parcelNumber(r.suborderId)),
      });
    }
    return { ...page, items };
  }
}
