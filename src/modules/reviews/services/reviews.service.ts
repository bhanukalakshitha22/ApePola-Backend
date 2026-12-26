import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { type PageDto, paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { RateLimitService } from '../../../services/redis/rate-limit.service.js';
import { SuborderStatus as S } from '../../orders/enums/orders.enums.js';
import { OrdersService } from '../../orders/services/orders.service.js';
import { CatalogService } from '../../products/services/catalog.service.js';
import { ApplicationsService } from '../../sellers/services/applications.service.js';
import { StoresService } from '../../stores/services/stores.service.js';
import { UsersService } from '../../users/services/users.service.js';
import { BusinessReviewsService } from '../../wholesale-orders/services/business-reviews.service.js';
import type { ReviewDto, ReviewListDto, ShopReviewsDto } from '../dtos/reviews.dto.js';
import { ReviewKind, ReviewSort } from '../enums/reviews.enums.js';
import type { ProductReview } from '../models/reviews.models.js';
import { ReviewsRepository } from '../repository/reviews.repository.js';

/** Everyone sees "Nimal S.", never the full name. */
const shortName = (name: string) => { const [first, ...rest] = name.split(/\s+/); return rest.length ? `${first} ${[...rest.at(-1)!][0]}.` : first; };

/** What customers and sellers do with reviews (REV). */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly reviews: ReviewsRepository, private readonly orders: OrdersService, private readonly catalog: CatalogService, private readonly stores: StoresService, private readonly sellers: ApplicationsService,
    private readonly users: UsersService, private readonly business: BusinessReviewsService, private readonly limit: RateLimitService, private readonly tx: TransactionService,
  ) {}

  async write(userId: string, d: ReviewDto) {
    const { p, side } = await this.orders.parcelOf(userId, d.parcelId);
    if (side !== 'customer' || !p.items.some((i) => i.productId === d.productId)) throw new NotFoundException({ code: 'PURCHASE_NOT_FOUND', message: 'You did not buy this product in this parcel.' });
    if (p.status !== S.Delivered && p.status !== S.Completed) throw new ConflictException({ code: 'NOT_DELIVERED', message: 'You can write a review after the delivery.' });
    await this.tx.run(async () => {
      if (!(await this.reviews.add({ suborderId: p.id, productId: d.productId, storeId: p.storeId, userId, rating: d.rating, text: d.text ?? null }))) throw new ConflictException({ code: 'ALREADY_REVIEWED', message: 'You already reviewed this purchase.' });
      await this.count({ productId: d.productId, storeId: p.storeId, rating: d.rating }, 1);
    });
  }
  /** Also hidden ones, with the reason (REV-05). */
  async mine(userId: string, p: PageDto) {
    const [rows, total] = await this.reviews.ofUser(userId, (p.page - 1) * p.size, p.size);
    const shops = await this.stores.names([...new Set(rows.map((r) => r.storeId))]);
    return paged(await this.withProducts(rows, (r) => ({ parcelId: r.suborderId, shop: shops.find((s) => s.id === r.storeId)!.name, removed: !!r.hiddenAt, removedReason: r.hiddenReason })), total, p);
  }
  async toWrite(userId: string) {
    const rows = await this.reviews.toWrite(userId);
    const pictures = await this.catalog.pictures([...new Set(rows.map((r) => r.productId))]);
    return rows.map((r) => ({ ...r, ...pictures.get(r.productId) }));
  }

  // ---- public ----
  async ofProduct(slug: string, f: ReviewListDto) {
    const productId = await this.catalog.idOf(slug);
    const [rows, total] = await this.reviews.visible({ productId }, f.sort, (f.page - 1) * f.size, f.size);
    return { ...paged(await this.public(rows), total, f), stars: await this.reviews.stars(productId) };
  }
  async ofStore(slug: string, f: ReviewListDto) {
    const { id } = await this.stores.bySlug(slug);
    const [rows, total] = await this.reviews.visible({ storeId: id }, f.sort, (f.page - 1) * f.size, f.size);
    const names = await this.public(rows);
    return paged(await this.withProducts(rows, (_r, i) => ({ by: names[i].by })), total, f);
  }

  // ---- the shop ----
  async ofMyShop(userId: string, p: ShopReviewsDto) {
    const storeId = await this.storeOf(userId);
    const skip = (p.page - 1) * p.size;
    const open = await this.reviews.toAnswer(storeId, skip, p.size), all = await this.reviews.visible({ storeId }, ReviewSort.Newest, skip, p.size);
    const [rows, total] = p.list ? open : all;
    const names = await this.public(rows);
    return { ...paged(await this.withProducts(rows, (_r, i) => ({ by: names[i].by })), total, p), counts: { 'to-answer': open[1], all: all[1] } };
  }
  /** Once (REV-03). */
  async reply(userId: string, id: string, text: string) {
    const r = await this.reviews.byId(id);
    if (!r || r.hiddenAt || r.storeId !== (await this.storeOf(userId))) throw this.missing();
    if (!(await this.reviews.reply(id, text))) throw new ConflictException({ code: 'ALREADY_REPLIED', message: 'You already replied to this review.' });
  }

  /** Anyone who can read it (REV-03). */
  async report(userId: string, kind: ReviewKind, id: string, reason: string) {
    await this.limit.hit(`review-report:${userId}`, 30, 24 * 3600);
    if (kind === ReviewKind.Business) { if (!(await this.business.canRead(userId, id))) throw this.missing(); }
    else {
      const r = await this.reviews.byId(id);
      if (!r || r.hiddenAt) throw this.missing();
      if (r.userId === userId) throw new ForbiddenException({ code: 'OWN_REVIEW', message: 'This is your own review.' });
    }
    await this.reviews.report(kind, id, userId, reason);
  }

  /** The rating of the product and of the shop change together (REV-02). */
  async count(r: Pick<ProductReview, 'productId' | 'storeId' | 'rating'>, n: 1 | -1) {
    await this.catalog.addRating(r.productId, n, r.rating);
    await this.stores.addRating(r.storeId, n, r.rating);
  }
  missing() { return new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'This review does not exist.' }); }

  private async storeOf(userId: string) { return this.stores.idOf(await this.sellers.approvedBusinessId(userId)); }
  private async public(rows: ProductReview[]) {
    const out = [];
    for (const r of rows) out.push({ ...this.view(r), by: shortName((await this.users.find(r.userId))!.name) });
    return out;
  }
  private async withProducts<T>(rows: ProductReview[], more: (r: ProductReview, i: number) => T) {
    const facts = await this.catalog.facts(rows.map((r) => r.productId));
    return rows.map((r, i) => { const p = facts.find((x) => x.id === r.productId)!; return { ...this.view(r), product: { id: p.id, slug: p.slug, name: p.name, imageUrl: p.imageUrl }, ...more(r, i) }; });
  }
  private view(r: ProductReview) { return { id: r.id, rating: r.rating, text: r.text, reply: r.reply, repliedAt: r.repliedAt, createdAt: r.createdAt }; }
}
