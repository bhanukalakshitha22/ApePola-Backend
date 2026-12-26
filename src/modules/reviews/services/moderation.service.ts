import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { CatalogService } from '../../products/services/catalog.service.js';
import { ApplicationsService } from '../../sellers/services/applications.service.js';
import { StoresService } from '../../stores/services/stores.service.js';
import { BusinessReviewsService } from '../../wholesale-orders/services/business-reviews.service.js';
import type { ReviewFilterDto } from '../dtos/reviews.dto.js';
import { ReviewKind } from '../enums/reviews.enums.js';
import { ReviewsRepository } from '../repository/reviews.repository.js';
import { ReviewsService } from './reviews.service.js';

/** An administrator keeps, hides or shows a review, but never changes its words or stars (REV-05 to REV-07). */
@Injectable()
export class ModerationService {
  constructor(
    private readonly reviews: ReviewsRepository, private readonly service: ReviewsService, private readonly business: BusinessReviewsService, private readonly stores: StoresService, private readonly sellers: ApplicationsService,
    private readonly catalog: CatalogService, private readonly notifications: NotificationsService, private readonly audit: AuditLogsService, private readonly tx: TransactionService,
  ) {}

  async list(f: ReviewFilterDto) {
    const rows = await this.reviews.search(f);
    return { ...paged(rows.map(({ total: _t, ...r }) => r), rows[0]?.total ?? 0, f), counts: await this.reviews.counts() };
  }
  /** The reports are answered, and nothing changes. */
  keep(by: string, kind: ReviewKind, id: string, reason: string) { return this.decide(by, kind, id, 'keep', reason); }
  hide(by: string, kind: ReviewKind, id: string, reason: string) { return this.decide(by, kind, id, 'hide', reason); }
  show(by: string, kind: ReviewKind, id: string, reason: string) { return this.decide(by, kind, id, 'show', reason); }

  private async decide(by: string, kind: ReviewKind, id: string, what: 'keep' | 'hide' | 'show', reason: string) {
    await this.tx.run(async () => {
      const change = kind === ReviewKind.Customer ? await this.customer(by, id, what, reason) : await this.fromBusiness(by, id, what, reason);
      if (!change) throw new ConflictException({ code: 'STATUS', message: what === 'hide' ? 'This review is hidden already.' : 'This review is not hidden.' });
      await this.reviews.resolve(kind, id);
      await this.audit.record(by, `review.${what}`, `${kind}_review`, id, reason);
    });
  }
  private async customer(by: string, id: string, what: 'keep' | 'hide' | 'show', reason: string) {
    const r = await this.reviews.locked(id);
    if (!r) throw this.service.missing();
    this.notMine(by, [r.userId, await this.sellers.ownerOf(await this.stores.businessOf(r.storeId))]);
    if (what === 'keep') return !r.hiddenAt;
    if (!!r.hiddenAt === (what === 'hide')) return false;
    await this.reviews.update(id, what === 'hide' ? { hiddenAt: new Date(), hiddenBy: by, hiddenReason: reason } : { hiddenAt: null, hiddenBy: null, hiddenReason: null });
    await this.service.count(r, what === 'hide' ? -1 : 1);
    if (what === 'hide') {
      const [p] = await this.catalog.facts([r.productId]);
      await this.notifications.notify(r.userId, E.ReviewHidden, { about: p.name.en ?? Object.values(p.name)[0], reason });
    }
    return true;
  }
  private async fromBusiness(by: string, id: string, what: 'keep' | 'hide' | 'show', reason: string) {
    const owners = await this.business.owners(id);
    if (!owners.length) throw this.service.missing();
    this.notMine(by, owners);
    if (what === 'keep') return !(await this.business.isHidden(id));
    const done = await this.business.setHidden(id, what === 'hide' ? { by, reason } : null);
    if (done && what === 'hide') await this.notifications.notify(owners[0], E.ReviewHidden, { about: await this.business.aboutName(id), reason });
    return done;
  }
  private notMine(by: string, people: string[]) { if (people.includes(by)) throw new ForbiddenException({ code: 'OWN_REVIEW', message: 'Someone else must decide about a review of your own or of your shop.' }); }
}
