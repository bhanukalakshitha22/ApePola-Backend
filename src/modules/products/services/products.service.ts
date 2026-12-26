import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { type PageDto, paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { StorageService } from '../../../services/storage/storage.service.js';
import { ApplicationsService } from '../../sellers/services/applications.service.js';
import { StoresService } from '../../stores/services/stores.service.js';
import { SubscriptionService } from '../../subscription/services/subscription.service.js';
import { TaxonomyService } from '../../taxonomy/services/taxonomy.service.js';
import type { CreateProductDto, SellerProductFilterDto, SetStockDto, UpdateProductDto } from '../dtos/products.dto.js';
import { AvailabilityType, ChangeStatus, ProductStatus as S } from '../enums/products.enums.js';
import type { Content, Product, ProductTexts, ProductVariant } from '../models/products.models.js';
import { type FullProduct, ProductsRepository } from '../repository/products.repository.js';
import { checkDetails, checkFood, checkPhotos, cleanAvailability, type Details, type VariantInput } from '../validators/product-rules.js';
import { isLimited } from './availability.js';
import { cents, money } from './prices.js';
import { StockService } from './stock.service.js';

const MAX_UPLOADS = 24;
/** A product name in one language, for messages. */
export const anyName = (t: ProductTexts) => (t.en ?? t.si ?? t.ta)!.name;

/** What the seller does with their own products. The administrator's side is in product-checks.service.ts. */
@Injectable()
export class ProductsService {
  constructor(
    private readonly products: ProductsRepository, private readonly stock: StockService, private readonly sellers: ApplicationsService, private readonly stores: StoresService,
    private readonly taxonomy: TaxonomyService, private readonly subscriptions: SubscriptionService, private readonly storage: StorageService, private readonly tx: TransactionService,
  ) {}

  async list(ownerId: string, f: SellerProductFilterDto) {
    const { storeId, businessId } = await this.shop(ownerId);
    const [rows, total] = await this.products.sellerList(storeId, f);
    const checks = await this.products.lastChanges(rows.map((p) => p.id));
    const items = (await this.products.full(rows.map((p) => p.id))).map((p) => ({
      id: p.id, slug: p.slug, status: p.status, reason: p.statusReason, name: this.names(p.texts), unit: p.unit, price: p.price, discountPrice: p.discountPrice, imageUrl: this.storage.publicUrl(p.images[0]?.fileKey ?? null),
      availability: p.availability.type, stock: isLimited(p.availability.type) ? p.variants.reduce((n, v) => n + v.stock, 0) : null, lowStock: isLimited(p.availability.type) && p.variants.some((v) => v.stock < v.lowStockLevel), createdAt: p.createdAt,
      categoryId: p.categoryId, rule: cleanAvailability(p.availability), lastTier: p.tiersEnabled ? (p.tiers.map(({ minQty, unitPrice }) => ({ minQty, unitPrice })).at(-1) ?? null) : null, variants: p.variants.map(option),
      lastCheck: checks.filter((c) => c.productId === p.id).map(({ kind, status, reason }) => ({ kind, status, reason }))[0] ?? null,
    }));
    return { ...paged(items, total, f), active: await this.products.countActive(storeId, NONE), limit: await this.subscriptions.productLimit(businessId), counts: await this.products.sellerCounts(storeId) };
  }
  async one(ownerId: string, id: string) { return this.view((await this.mine(ownerId, id)).id); }

  async create(ownerId: string, dto: CreateProductDto) {
    const { storeId } = await this.shop(ownerId);
    const texts = this.texts(dto.texts);
    await this.taxonomy.productCategory(dto.categoryId);
    const d: Details = {
      unit: dto.unit, price: dto.price, discountPrice: dto.discountPrice ?? null, minQty: dto.minQty ?? 1, maxQty: dto.maxQty ?? Math.max(20, dto.minQty ?? 1), optionName: dto.optionName ?? null,
      tiersEnabled: dto.tiersEnabled ?? false, tiers: dto.tiers ?? [], variants: dto.variants ?? [{}], availability: cleanAvailability(dto.availability ?? { type: AvailabilityType.InStock }), ingredients: dto.ingredients ?? null, shelfLife: dto.shelfLife ?? null,
    };
    checkDetails(d);
    if (d.variants.some((v) => v.id)) throw this.unknownOption();
    const id = await this.tx.run(async () => {
      const productId = await this.products.create({ storeId, categoryId: dto.categoryId, status: S.Draft, ...this.columns(d) });
      await this.products.setContent(productId, { texts, categoryId: dto.categoryId, images: [] });
      await this.saveParts(productId, d, [], ownerId);
      return productId;
    });
    return this.view(id);
  }

  /**
   * Prices, stock and availability change at once. On a product that was approved before,
   * a new name, photo, description or category waits for an administrator (PRD-18).
   */
  async update(ownerId: string, id: string, dto: UpdateProductDto) {
    await this.mine(ownerId, id);
    for (const k of ['texts', 'categoryId', 'unit', 'price', 'minQty', 'maxQty', 'variants', 'tiersEnabled', 'tiers', 'availability', 'images'] as const)
      if (dto[k] === null) throw new BadRequestException({ code: 'INVALID_INPUT', message: `${k} cannot be empty.` });
    await this.tx.run(async () => {
      const [p] = await this.lockedFull(id);
      const waiting = await this.products.waitingChange(id);
      const now = this.contentOf(p);
      const asked: Content = { ...(waiting ? { ...waiting.newValues, categoryId: waiting.categoryId } : now), ...(dto.texts && { texts: this.texts(dto.texts) }), ...(dto.categoryId && { categoryId: dto.categoryId }), ...(dto.images && { images: dto.images }) };
      const d = this.merge(p, dto);
      checkDetails(d);
      const approved = p.status === S.Live || p.status === S.Hidden;
      const category = await this.taxonomy.productCategory(asked.categoryId, p.status === S.Draft || p.status === S.Rejected || !!dto.categoryId);
      if (approved || p.status === S.Waiting) checkFood(category.needsFoodDetails || (await this.taxonomy.productCategory(p.categoryId, false)).needsFoodDetails, d);

      if (dto.texts || dto.categoryId || dto.images) {
        if (p.status === S.Waiting) throw new ConflictException({ code: 'WAITING_FOR_CHECK', message: 'An administrator is checking this product. Take it back first to change it.' });
        if (dto.images && (await this.products.imagesById(id, dto.images)).length !== dto.images.length) throw new BadRequestException({ code: 'PHOTO_NOT_FOUND', message: 'Upload the photo again.' });
        if (!approved) await this.products.setContent(id, asked);
        else {
          checkPhotos(asked.images.length);
          // The old request can no longer be approved, so nobody approves something they did not see.
          if (waiting) await this.products.updateChange(waiting.id, { status: ChangeStatus.Replaced });
          if (!same(asked, now)) await this.products.addChange(id, 'edit', asked);
        }
      }
      await this.products.update(id, this.columns(d));
      await this.saveParts(id, { ...d, variants: dto.variants ?? [] }, dto.variants ? p.variants : null, ownerId);
    });
    return this.view(id);
  }

  async addPhoto(ownerId: string, id: string, fileKey: string) {
    await this.mine(ownerId, id);
    if ((await this.products.countImages(id)) >= MAX_UPLOADS) throw new ConflictException({ code: 'TOO_MANY_PHOTOS', message: 'Too many photos. Photos you do not use are deleted after a day.' });
    const image = await this.products.addImage(id, await this.storage.save('public', `products/${id}`, { by: ownerId, key: fileKey }, 'image'));
    return { id: image.id, url: this.storage.publicUrl(image.fileKey) };
  }

  /** Every new product is checked before customers see it (PRD-07, D14). */
  submit(ownerId: string, id: string) {
    return this.step(ownerId, id, [S.Draft, S.Rejected], async (p, businessId) => {
      checkPhotos(p.images.length);
      checkFood((await this.taxonomy.productCategory(p.categoryId)).needsFoodDetails, p);
      await this.checkLimit(p, businessId);
      await this.products.addChange(id, 'new', this.contentOf(p));
      await this.products.update(id, { status: S.Waiting, statusReason: null });
    });
  }
  /** Takes back a new product or an edit that is waiting. */
  takeBack(ownerId: string, id: string) {
    return this.step(ownerId, id, [S.Waiting, S.Live, S.Hidden], async (p) => {
      const waiting = await this.products.waitingChange(id);
      if (!waiting) throw new ConflictException({ code: 'NOTHING_WAITING', message: 'Nothing is waiting for a check.' });
      await this.products.updateChange(waiting.id, { status: ChangeStatus.Withdrawn });
      if (p.status === S.Waiting) await this.products.update(id, { status: S.Draft });
    });
  }
  hide(ownerId: string, id: string) { return this.step(ownerId, id, [S.Live], async () => { await this.products.update(id, { status: S.Hidden }); }); }
  show(ownerId: string, id: string) {
    return this.step(ownerId, id, [S.Hidden], async (p, businessId) => {
      await this.taxonomy.productCategory(p.categoryId);
      await this.checkLimit(p, businessId);
      await this.products.update(id, { status: S.Live });
    });
  }
  async remove(ownerId: string, id: string) {
    await this.mine(ownerId, id);
    await this.tx.run(async () => {
      await this.lockedFull(id);
      const waiting = await this.products.waitingChange(id);
      if (waiting) await this.products.updateChange(waiting.id, { status: ChangeStatus.Withdrawn });
      await this.products.update(id, { removedAt: new Date() });
    });
  }

  async setStock(ownerId: string, id: string, variantId: string, dto: SetStockDto) {
    await this.mine(ownerId, id);
    const { stock, change } = dto;
    if ((stock == null) === (change == null)) throw new BadRequestException({ code: 'INVALID_INPUT', message: 'Send "stock" or "change", not both.' });
    const [p] = await this.products.full([id]);
    await this.stock.set(variantId, id, (now) => (stock != null ? stock : now + change!), dto.reason, ownerId, isLimited(p.availability.type) ? { ownerId, name: anyName(p.texts) } : null);
    return this.view(id);
  }
  async stockHistory(ownerId: string, id: string, page: PageDto) { await this.mine(ownerId, id); return this.stock.history(id, page); }

  // ---- shared with product-checks.service.ts ----
  async lockedFull(id: string): Promise<[FullProduct]> {
    if (!(await this.products.locked(id))) throw this.missing();
    return [(await this.products.full([id]))[0]];
  }
  contentOf(p: FullProduct): Content { return { texts: p.texts, categoryId: p.categoryId, images: p.images.map((i) => i.id) }; }

  // ---- helpers ----
  private async step(ownerId: string, id: string, from: S[], work: (p: FullProduct, businessId: string) => Promise<void>) {
    const { businessId } = await this.mine(ownerId, id);
    await this.tx.run(async () => {
      const [p] = await this.lockedFull(id);
      if (!from.includes(p.status)) throw new ConflictException({ code: 'WRONG_STATUS', message: `This is not possible while the product is "${p.status}".`, status: p.status });
      await work(p, businessId);
    });
    return this.view(id);
  }
  /** Two products sent at the same moment cannot both take the last place (SUB-03). */
  private async checkLimit(p: Product, businessId: string) {
    await this.tx.lock(`products:${p.storeId}`);
    const limit = await this.subscriptions.productLimit(businessId);
    if ((await this.products.countActive(p.storeId, p.id)) >= limit) throw new ForbiddenException({ code: 'PRODUCT_LIMIT', message: `Your plan allows ${limit} active products. Hide one, or move to a bigger plan.`, limit });
  }
  private async shop(ownerId: string) {
    const businessId = await this.sellers.approvedBusinessId(ownerId);
    return { businessId, storeId: await this.stores.idOf(businessId) };
  }
  private async mine(ownerId: string, id: string) {
    const { businessId, storeId } = await this.shop(ownerId);
    const p = await this.products.one(id);
    if (p?.storeId !== storeId) throw this.missing();
    return { id: p.id, businessId };
  }

  private texts(dto: ProductTexts): ProductTexts {
    const texts = Object.fromEntries((['en', 'si', 'ta'] as const).filter((l) => dto[l]).map((l) => [l, { name: dto[l]!.name, description: dto[l]!.description }]));
    if (!Object.keys(texts).length) throw new BadRequestException({ code: 'NAME_MISSING', message: 'Write the name in at least one language.' });
    return texts;
  }
  private merge(p: FullProduct, dto: UpdateProductDto): Details {
    const or = <T>(next: T | undefined, old: T) => (next === undefined ? old : next);
    return {
      unit: or(dto.unit, p.unit), price: or<string | number>(dto.price, p.price), discountPrice: or<string | number | null>(dto.discountPrice, p.discountPrice), minQty: or(dto.minQty, p.minQty), maxQty: or(dto.maxQty, p.maxQty),
      optionName: or(dto.optionName, p.optionName), tiersEnabled: or(dto.tiersEnabled, p.tiersEnabled), tiers: or<Details['tiers']>(dto.tiers, p.tiers.map(({ minQty, unitPrice }) => ({ minQty, unitPrice }))), variants: or<VariantInput[]>(dto.variants, p.variants),
      availability: dto.availability ? cleanAvailability(dto.availability) : p.availability, ingredients: or(dto.ingredients, p.ingredients), shelfLife: or(dto.shelfLife, p.shelfLife),
    };
  }
  private columns(d: Details): Partial<Product> {
    const amount = (v: string | number) => money(cents(v));
    const named = d.variants.some((v) => v.name);
    return { unit: d.unit, price: amount(d.price), discountPrice: d.discountPrice == null ? null : amount(d.discountPrice), minQty: d.minQty, maxQty: d.maxQty, optionName: named ? d.optionName : null, tiersEnabled: d.tiersEnabled, ingredients: d.ingredients, shelfLife: d.shelfLife };
  }
  /** `old` is null when the options do not change. */
  private async saveParts(productId: string, d: Details, old: FullProduct['variants'] | null, userId: string) {
    await this.products.setTiers(productId, d.tiers.map((t) => ({ minQty: t.minQty, unitPrice: money(cents(t.unitPrice)) })));
    await this.products.setAvailability({ ...d.availability, productId });
    if (!old) return;
    // An option without an ID but with a known name is the same option, so its stock is not lost.
    const pairs = d.variants.map((v) => ({ v, was: old.find((o) => (v.id ? o.id === v.id : (o.name ?? '').toLowerCase() === (v.name ?? '').toLowerCase())) }));
    if (pairs.some(({ v, was }) => v.id && !was) || new Set(pairs.filter((x) => x.was).map((x) => x.was!.id)).size !== pairs.filter((x) => x.was).length) throw this.unknownOption();
    if (pairs.some(({ v, was }) => was && v.stock !== undefined && v.stock !== was.stock)) throw new BadRequestException({ code: 'STOCK_NEEDS_REASON', message: 'Change the stock on the stock page, with a reason.' });
    for (const o of old) if (!pairs.some((x) => x.was?.id === o.id)) await this.products.updateVariant(o.id, { removedAt: new Date() });
    for (const [position, { v, was }] of pairs.entries()) {
      const row = { name: v.name ?? null, price: v.price == null ? null : money(cents(v.price)), position };
      if (was) await this.products.updateVariant(was.id, { ...row, ...(v.lowStockLevel !== undefined && { lowStockLevel: v.lowStockLevel }) });
      else await this.stock.first(await this.products.addVariant({ ...row, productId, stock: v.stock ?? 0, lowStockLevel: v.lowStockLevel ?? 0 }), v.stock ?? 0, userId);
    }
  }

  private async view(id: string) {
    const [p] = await this.products.full([id]);
    const last = await this.products.lastChange(id);
    const waiting = last?.status === ChangeStatus.Waiting ? last : null;
    const photos = waiting ? await this.products.imagesById(id, waiting.newValues.images) : [];
    const url = (key: string) => this.storage.publicUrl(key);
    return {
      id: p.id, slug: p.slug, status: p.status, reason: p.statusReason, texts: p.texts, categoryId: p.categoryId, images: p.images.map((i) => ({ id: i.id, url: url(i.fileKey) })), unit: p.unit, price: p.price, discountPrice: p.discountPrice, minQty: p.minQty, maxQty: p.maxQty,
      optionName: p.optionName, variants: p.variants.map(option), tiersEnabled: p.tiersEnabled, tiers: p.tiers.map((t) => ({ minQty: t.minQty, unitPrice: t.unitPrice })),
      availability: cleanAvailability(p.availability), ingredients: p.ingredients, shelfLife: p.shelfLife, createdAt: p.createdAt,
      lastCheck: last && { kind: last.kind, status: last.status, reason: last.reason, sentAt: last.createdAt },
      waitingEdit: waiting?.kind === 'edit' ? { texts: waiting.newValues.texts, categoryId: waiting.categoryId, images: waiting.newValues.images.map((x) => ({ id: x, url: url(photos.find((i) => i.id === x)!.fileKey) })) } : null,
    };
  }
  private names(t: ProductTexts) { return Object.fromEntries(Object.entries(t).map(([l, x]) => [l, x.name])); }
  private missing() { return new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'This product does not exist.' }); }
  private unknownOption() { return new BadRequestException({ code: 'OPTION_NOT_FOUND', message: 'This option does not exist.' }); }
}
const option = (v: ProductVariant) => ({ id: v.id, name: v.name, price: v.price, stock: v.stock, reserved: v.reserved, lowStockLevel: v.lowStockLevel });
const NONE = '00000000-0000-0000-0000-000000000000';
/** PostgreSQL may save the languages in another order, so each part is compared. */
const same = (a: Content, b: Content) =>
  a.categoryId === b.categoryId && a.images.join() === b.images.join() && (['en', 'si', 'ta'] as const).every((l) => a.texts[l]?.name === b.texts[l]?.name && a.texts[l]?.description === b.texts[l]?.description);
