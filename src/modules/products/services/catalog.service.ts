import { Injectable, NotFoundException } from '@nestjs/common';
import { paged } from '../../../common/dtos/page.dto.js';
import { rating } from '../../../common/ratings.js';
import { StorageService } from '../../../services/storage/storage.service.js';
import { StoresService } from '../../stores/services/stores.service.js';
import type { CatalogFilterDto } from '../dtos/catalog.dto.js';
import type { CatalogRow } from '../pipelines/catalog-search.pipeline.js';
import { CatalogRepository } from '../repository/catalog.repository.js';
import { type FullProduct, ProductsRepository } from '../repository/products.repository.js';
import { cleanAvailability } from '../validators/product-rules.js';
import { availabilityNow, colomboDay, isLimited } from './availability.js';
import { basePrice, cents, type Priced, priceLevels } from './prices.js';

/** The most a customer can order now. */
const limitedMax = (p: FullProduct, stock: number) => (isLimited(p.availability.type) ? Math.min(p.maxQty, stock) : p.maxQty);

/** One option of a product, with everything a cart needs. */
export type Buyable = {
  variantId: string; productId: string; slug: string; name: Record<string, string>; optionName: string | null; imageUrl: string | null; unit: string; minQty: number; maxQty: number; isFresh: boolean;
  priced: Priced; ownPrice: string | null; /** Null when the stock is not a limit. */ free: number | null; canOrder: boolean; offSeason: boolean; readyDate: string | null; store: CatalogRow['store'];
};

/** What customers see. */
@Injectable()
export class CatalogService {
  constructor(private readonly catalog: CatalogRepository, private readonly products: ProductsRepository, private readonly storage: StorageService, private readonly stores: StoresService) {}

  async search(f: CatalogFilterDto) {
    const [rows, total] = await this.catalog.search(f, Number(colomboDay(new Date()).slice(5, 7)));
    return paged(await this.cards(rows), total, f);
  }
  async bySlug(slug: string) {
    const row = await this.need(slug);
    const [p] = await this.products.full([row.id]);
    const limited = isLimited(p.availability.type);
    const stock = this.stock(p);
    return {
      ...this.card(p, row), description: this.each(p, 'description'), images: p.images.map((i) => this.storage.publicUrl(i.fileKey)), minQty: p.minQty, maxQty: limitedMax(p, stock),
      optionName: p.optionName, options: p.variants.map((v) => ({ id: v.id, name: v.name, price: basePrice(p, v.price), stock: limited ? v.stock - v.reserved : null })),
      priceLevels: priceLevels(p, limitedMax(p, stock)), ingredients: p.ingredients, shelfLife: p.shelfLife,
    };
  }
  /** How many products each district has, for the district pages and the sitemap (SRC-04). */
  areas() { return this.catalog.areas(); }
  async related(slug: string) { return this.cards(await this.catalog.related(await this.need(slug), 8)); }

  /** Used by the cart and by orders. An option that cannot be bought any more is left out. */
  async buyable(variantIds: string[]): Promise<Buyable[]> {
    const rows = await this.catalog.byVariants(variantIds);
    const full = await this.products.full(rows.map((r) => r.id));
    return full.flatMap((p) => p.variants.filter((v) => variantIds.includes(v.id)).map((v) => {
      const r = rows.find((x) => x.id === p.id)!;
      const free = isLimited(p.availability.type) ? v.stock - v.reserved : null;
      const now = availabilityNow(p.availability, free ?? 0);
      return {
        variantId: v.id, productId: p.id, slug: p.slug!, name: this.each(p, 'name'), optionName: v.name, imageUrl: this.storage.publicUrl(p.images[0]?.fileKey ?? null), unit: p.unit, minQty: p.minQty, maxQty: p.maxQty, isFresh: r.fresh,
        priced: { price: p.price, discountPrice: p.discountPrice, tiersEnabled: p.tiersEnabled, tiers: p.tiers }, ownPrice: v.price, free, canOrder: now.canOrder, offSeason: now.offSeason, readyDate: now.readyDate, store: r.store,
      };
    }));
  }

  /** Plain facts about products of any status, for wholesale. `ownPrices` has one entry for each option. */
  async facts(ids: string[]) {
    if (!ids.length) return [];
    const full = await this.products.full([...new Set(ids)]);
    const shops = await this.stores.names([...new Set(full.map((p) => p.storeId))]);
    return full.map((p) => {
      const shop = shops.find((s) => s.id === p.storeId)!;
      return {
        id: p.id, storeId: p.storeId, businessId: shop.businessId, categoryId: p.categoryId, variantId: p.variants[0]?.id ?? null, slug: p.slug, name: this.each(p, 'name'), unit: p.unit, imageUrl: this.storage.publicUrl(p.images[0]?.fileKey ?? null), removed: !!p.removedAt, isLive: p.status === 'live' && !p.removedAt && shop.isActive,
        priced: { price: p.price, discountPrice: p.discountPrice, tiersEnabled: p.tiersEnabled, tiers: p.tiers } as Priced, ownPrices: p.variants.length ? p.variants.map((v) => v.price) : [null],
      };
    });
  }

  /** Small pictures for old orders, also of products that are not sold any more. */
  async pictures(productIds: string[]) { return new Map((await this.products.full(productIds)).map((p) => [p.id, { slug: p.slug, imageUrl: this.storage.publicUrl(p.images[0]?.fileKey ?? null) }])); }

  async idOf(slug: string) { return (await this.need(slug)).id; }
  /** Cards of these products, in this order. Products that customers cannot see are left out. */
  async some(ids: string[]) { return this.cards(await this.catalog.visible(ids)); }
  /** For the reviews module. */
  async addRating(productId: string, n: 1 | -1, stars: number) { await this.catalog.addRating(productId, n, n * stars); }

  async favourites(userId: string) { return this.cards(await this.catalog.favourites(userId)); }
  async addFavourite(userId: string, productId: string) {
    if (!(await this.catalog.isVisible(productId))) throw this.missing();
    await this.catalog.addFavourite(userId, productId);
  }
  removeFavourite(userId: string, productId: string) { return this.catalog.removeFavourite(userId, productId); }

  private async cards(rows: CatalogRow[]) {
    const full = await this.products.full(rows.map((r) => r.id));
    return full.map((p) => this.card(p, rows.find((r) => r.id === p.id)!));
  }
  private card(p: FullProduct, r: CatalogRow) {
    const now = availabilityNow(p.availability, this.stock(p));
    const prices = p.variants.map((v) => basePrice(p, v.price)).sort((a, b) => cents(a) - cents(b));
    return {
      id: p.id, slug: p.slug, name: this.each(p, 'name'), category: r.category, subcategory: r.subcategory, unit: p.unit, price: p.price, discountPrice: p.discountPrice, fromPrice: prices[0], bestLevel: priceLevels(p, limitedMax(p, this.stock(p))).at(-1) ?? null, soldCount: r.soldCount, imageUrl: this.storage.publicUrl(p.images[0]?.fileKey ?? null),
      // A shop that is closed for a while still shows its products, but nobody can order (STO-03).
      availability: { type: p.availability.type, ...now, canOrder: now.canOrder && !r.store.isClosed }, rule: cleanAvailability(p.availability), rating: rating(p), store: r.store, publishedAt: p.publishedAt,
    };
  }
  private each(p: FullProduct, field: 'name' | 'description') { return Object.fromEntries(Object.entries(p.texts).map(([l, t]) => [l, t[field]])) as Record<string, string>; }
  private stock(p: FullProduct) { return p.variants.reduce((n, v) => n + v.stock - v.reserved, 0); }
  private async need(slug: string) {
    const row = await this.catalog.bySlug(slug);
    if (!row) throw this.missing();
    return row;
  }
  private missing() { return new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'This product is not on ApePola.' }); }
}
