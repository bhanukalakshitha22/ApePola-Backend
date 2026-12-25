import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { type PageDto, paged } from '../../../common/dtos/page.dto.js';
import { AccessService } from '../../b2b/services/access.service.js';
import type { BusinessReviewDto } from '../dtos/wholesale-orders.dto.js';
import { WholesaleStatus } from '../enums/wholesale-orders.enums.js';
import { WholesaleOrdersRepository } from '../repository/wholesale-orders.repository.js';
import { WholesaleOrdersService } from './wholesale-orders.service.js';

/** Businesses review each other after a delivered wholesale order (B2B-15). Hiding one is in the reviews module (REV-06). */
@Injectable()
export class BusinessReviewsService {
  constructor(private readonly orders: WholesaleOrdersRepository, private readonly wholesale: WholesaleOrdersService, private readonly access: AccessService) {}

  async write(userId: string, orderId: string, d: BusinessReviewDto) {
    const { me, o } = await this.wholesale.need(userId, orderId);
    if (o.status !== WholesaleStatus.Delivered) throw new ConflictException({ code: 'NOT_DELIVERED', message: 'You can write a review after the delivery.' });
    // The database also refuses a second one, if both come at the same moment.
    if (await this.orders.hasReviewed(orderId, me)) throw new ConflictException({ code: 'ALREADY_REVIEWED', message: 'You already reviewed this order.' });
    await this.orders.addReview({ orderId, byBusinessId: me, aboutBusinessId: o.buyerId === me ? o.supplierId : o.buyerId, rating: d.rating, text: d.text ?? null });
  }
  // ---- for the reviews module ----
  /** Can this person read it, and so report it? */
  async canRead(userId: string, id: string) {
    const r = await this.orders.review(id);
    if (!r || r.hiddenAt) return false;
    const me = await this.access.mine(userId);
    return [r.byBusinessId, r.aboutBusinessId].includes(me) || this.access.isActive(me);
  }
  async owners(id: string) { const r = await this.orders.review(id); return r ? [await this.access.ownerOf(r.byBusinessId), await this.access.ownerOf(r.aboutBusinessId)] : []; }
  async isHidden(id: string) { return !!(await this.orders.review(id))?.hiddenAt; }
  async aboutName(id: string) { const about = (await this.orders.review(id))!.aboutBusinessId; return (await this.access.cards([about])).get(about)?.name ?? ''; }
  /** False when it is already so. Call it inside a transaction. */
  async setHidden(id: string, hidden: { by: string; reason: string } | null) {
    const r = await this.orders.lockedReview(id);
    if (!r || !!r.hiddenAt === !!hidden) return false;
    await this.orders.updateReview(id, { hiddenAt: hidden && new Date(), hiddenBy: hidden?.by ?? null, hiddenReason: hidden?.reason ?? null });
    return true;
  }

  async reply(userId: string, id: string, text: string) {
    const r = await this.orders.review(id);
    if (!r || r.hiddenAt || r.aboutBusinessId !== (await this.access.mine(userId))) throw new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'This review does not exist.' });
    if (!(await this.orders.reply(id, text))) throw new ConflictException({ code: 'ALREADY_REPLIED', message: 'You already replied to this review.' });
  }
  /** Other businesses need an active plan. Everyone can read the reviews about their own business. */
  async about(userId: string, businessId: string, p: PageDto) {
    const me = await this.access.mine(userId);
    if (me !== businessId) await this.access.mineActive(userId);
    const [rows, total] = await this.orders.reviewsAbout(businessId, (p.page - 1) * p.size, p.size);
    const cards = await this.access.cards(rows.map((r) => r.byBusinessId));
    return paged(rows.map((r) => ({ id: r.id, rating: r.rating, text: r.text, reply: r.reply, repliedAt: r.repliedAt, createdAt: r.createdAt, by: { id: r.byBusinessId, name: cards.get(r.byBusinessId)!.name, type: cards.get(r.byBusinessId)!.type } })), total, p);
  }
}
