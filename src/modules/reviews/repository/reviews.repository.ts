import { Injectable } from '@nestjs/common';
import { IsNull, Not } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { ReviewFilterDto } from '../dtos/reviews.dto.js';
import { ReviewKind, ReviewSort } from '../enums/reviews.enums.js';
import { ProductReview, ReviewReport } from '../models/reviews.models.js';
import { ADMIN_COUNTS, adminReviews, TO_REVIEW } from '../pipelines/admin-reviews.pipeline.js';

const column = (kind: ReviewKind) => (kind === ReviewKind.Customer ? 'productReviewId' : 'businessReviewId');

@Injectable()
export class ReviewsRepository extends BaseRepository<ProductReview> {
  constructor(tx: TransactionService) { super(tx, ProductReview); }
  private get reports() { return this.tx.manager.getRepository(ReviewReport); }

  /** False when there is already one. */
  async add(r: Partial<ProductReview>) { return ((await this.repo.createQueryBuilder().insert().values(r).orIgnore().returning('id').execute()).raw as unknown[]).length > 0; }
  byId(id: string) { return this.repo.findOneBy({ id }); }
  locked(id: string) { return this.repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }); }
  update(id: string, change: Partial<ProductReview>) { return this.repo.update({ id }, change); }
  async reply(id: string, text: string) { return (await this.repo.update({ id, reply: IsNull() }, { reply: text, repliedAt: new Date() })).affected === 1; }
  visible(what: { productId: string } | { storeId: string }, sort: ReviewSort, skip: number, take: number) {
    const order = sort === ReviewSort.Newest ? {} : { rating: sort === ReviewSort.Highest ? 'DESC' as const : 'ASC' as const };
    return this.repo.findAndCount({ where: { ...what, hiddenAt: IsNull() }, order: { ...order, createdAt: 'DESC', id: 'ASC' }, skip, take });
  }
  /** With words, and not answered yet. */
  toAnswer(storeId: string, skip: number, take: number) { return this.repo.findAndCount({ where: { storeId, hiddenAt: IsNull(), reply: IsNull(), text: Not(IsNull()) }, order: { createdAt: 'DESC', id: 'ASC' }, skip, take }); }
  async stars(productId: string) {
    const rows = await this.query<{ rating: number; n: number }>('SELECT rating, count(*)::int AS n FROM product_reviews WHERE product_id = $1 AND hidden_at IS NULL GROUP BY rating', [productId]);
    return Object.fromEntries([5, 4, 3, 2, 1].map((s) => [s, rows.find((r) => r.rating === s)?.n ?? 0]));
  }
  ofUser(userId: string, skip: number, take: number) { return this.repo.findAndCount({ where: { userId }, order: { createdAt: 'DESC', id: 'ASC' }, skip, take }); }
  toWrite(userId: string) { return this.query<{ parcelId: string; number: string; productId: string; name: Record<string, string>; deliveredAt: Date }>(TO_REVIEW, [userId]); }

  // ---- reports ----
  /** The same person can report a review only once until staff decide. */
  async report(kind: ReviewKind, id: string, userId: string, reason: string) { await this.reports.createQueryBuilder().insert().values({ [column(kind)]: id, userId, reason }).orIgnore().execute(); }
  resolve(kind: ReviewKind, id: string) { return this.reports.update({ [column(kind)]: id, resolvedAt: IsNull() }, { resolvedAt: new Date() }); }
  async counts() { return (await this.query<{ reported: number; hidden: number; all: number }>(ADMIN_COUNTS))[0]; }
  search(f: ReviewFilterDto) { const s = adminReviews(f); return this.query<{ total: number }>(s.sql, s.params); }
}
