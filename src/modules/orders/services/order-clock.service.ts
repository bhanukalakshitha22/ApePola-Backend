import { Injectable, Logger } from '@nestjs/common';
import { AutoReason, SuborderStatus as S } from '../enums/orders.enums.js';
import { OrdersRepository } from '../repository/orders.repository.js';
import { HOURS_TO_ANSWER } from '../validators/order-rules.js';
import { OrderStepsService } from './order-steps.service.js';

/** Changes that happen because time is over. Each order is checked again after it is locked, so a payment in the last second is safe. */
@Injectable()
export class OrderClockService {
  private readonly log = new Logger(OrderClockService.name);
  constructor(private readonly orders: OrdersRepository, private readonly steps: OrderStepsService) {}

  async run() {
    await this.each(await this.orders.notPaidInTime(), (id) => this.steps.change(id, async (o) => {
      if (!o.paidAt && o.payBefore && o.payBefore <= new Date()) await this.steps.cancelUnpaid(o, null, AutoReason.NotPaid); // 4.3
    }));
    await this.each(await this.orders.notAnswered(HOURS_TO_ANSWER), (id) => this.steps.changeParcel(id, async (o, p) => {
      if (p.status === S.Placed) await this.steps.cancelPaid(o, p, null, AutoReason.NoAnswer); // ORD-02
    }));
    await this.each(await this.orders.returnTimeOver(), (id) => this.steps.changeParcel(id, async (_o, p) => {
      if (p.status === S.Delivered && !p.openReturns) await this.steps.complete(p);
    }));
  }
  /** One order with a problem must not stop the others. It is tried again a minute later. */
  private async each(ids: string[], work: (id: string) => Promise<unknown>) {
    for (const id of ids) await work(id).catch((e) => this.log.error(`Order ${id}`, e instanceof Error ? e.stack : String(e)));
  }
}
