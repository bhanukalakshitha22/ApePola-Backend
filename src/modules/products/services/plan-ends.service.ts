import { Injectable, Logger } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { ApplicationsService } from '../../sellers/services/applications.service.js';
import { StoresService } from '../../stores/services/stores.service.js';
import { SubscriptionService } from '../../subscription/services/subscription.service.js';
import { ProductsRepository } from '../repository/products.repository.js';

/** What happens around the end of a Business plan (SUB-04, SUB-05, D15). */
@Injectable()
export class PlanEndsService {
  private readonly log = new Logger(PlanEndsService.name);
  constructor(private readonly subscriptions: SubscriptionService, private readonly products: ProductsRepository, private readonly stores: StoresService, private readonly sellers: ApplicationsService, private readonly notifications: NotificationsService, private readonly tx: TransactionService) {}

  async run() {
    for (const s of await this.subscriptions.toRemind()) await this.one(s.id, async () => {
      if (await this.subscriptions.markReminded(s.id)) await this.notifications.notify(await this.sellers.ownerOf(s.businessId), E.PlanEnding, { until: s.until });
    });
    for (const s of await this.subscriptions.toClose()) await this.one(s.id, async () => {
      if (!(await this.subscriptions.markClosed(s.id)) || s.renewed) return;
      // The best sellers stay. The seller can change that by hiding one product and showing another.
      const limit = await this.subscriptions.productLimit(s.businessId);
      const hidden = (await this.stores.exists(s.businessId)) ? await this.products.keepBest(await this.stores.idOf(s.businessId), limit) : 0;
      await this.notifications.notify(await this.sellers.ownerOf(s.businessId), E.PlanEnded, { limit: String(limit), hidden: String(hidden) });
    });
  }
  private one(id: string, work: () => Promise<void>) { return this.tx.run(work).catch((e) => this.log.error(`Plan ${id}`, e instanceof Error ? e.stack : String(e))); }
}
