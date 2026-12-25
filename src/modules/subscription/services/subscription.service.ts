import { Injectable } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import { SubscriptionsRepository } from '../repository/subscriptions.repository.js';

const REMIND_DAYS = 3;
const day = (d: Date) => new Date(d.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);

@Injectable()
export class SubscriptionService {
  constructor(private readonly subscriptions: SubscriptionsRepository, private readonly audit: AuditLogsService, private readonly tx: TransactionService) {}
  async plans() { return (await this.subscriptions.plans()).map((p) => ({ name: p.name, monthlyPrice: p.monthlyPrice, productLimit: p.productLimit, wholesale: p.hasB2b })); }
  /** Every approved seller starts here. Free, with no end date (SUB-01). */
  startStandard(businessId: string) { return this.subscriptions.startStandard(businessId); }
  async current(businessId: string) { const s = await this.subscriptions.current(businessId); return s ? { name: s.name, endsAt: s.ends_at } : null; }
  async businessPrice() { return (await this.subscriptions.plans()).find((p) => p.name === 'business')!.monthlyPrice; }
  async setPrice(by: string, price: number) {
    await this.tx.run(async () => {
      await this.subscriptions.setPrice('business', price.toFixed(2));
      await this.audit.record(by, 'plan.price', 'plan', (await this.subscriptions.plans()).find((p) => p.name === 'business')!.id, price.toFixed(2));
    });
    return this.plans();
  }
  /** After a payment. Upgrading starts at once (SUB-05). */
  async addMonth(businessId: string, paymentId: string, price: string) {
    await this.tx.lock(`plan:${businessId}`);
    return { name: 'Business', until: day(await this.subscriptions.addMonth(businessId, paymentId, price)) };
  }
  async toRemind() { return (await this.subscriptions.toRemind(REMIND_DAYS)).map((s) => ({ id: s.id, businessId: s.businessId, until: day(s.endsAt) })); }
  toClose() { return this.subscriptions.toClose(); }
  markReminded(id: string) { return this.subscriptions.mark(id, 'reminded_at'); }
  markClosed(id: string) { return this.subscriptions.mark(id, 'closed_at'); }
  /** How many products can be active (SUB-03). */
  async productLimit(businessId: string) { return (await this.subscriptions.current(businessId))?.product_limit ?? 0; }
}
