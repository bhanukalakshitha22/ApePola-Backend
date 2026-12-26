import { Injectable } from '@nestjs/common';
import { In, IsNull, Not } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { ChangeFilterDto, SellerProductFilterDto } from '../dtos/products.dto.js';
import { ChangeStatus, ProductStatus } from '../enums/products.enums.js';
import { type Content, PriceTier, Product, ProductAvailability, ProductChange, ProductImage, type ProductTexts, ProductTranslation, ProductVariant } from '../models/products.models.js';
import { productCheckCounts, productCheckList } from '../pipelines/product-check-list.pipeline.js';
import { sellerProductCounts, sellerProductList } from '../pipelines/seller-product-list.pipeline.js';

/** A product with everything that belongs to it. */
export type FullProduct = Product & { texts: ProductTexts; images: ProductImage[]; variants: ProductVariant[]; tiers: PriceTier[]; availability: ProductAvailability };

@Injectable()
export class ProductsRepository extends BaseRepository<Product> {
  constructor(tx: TransactionService) { super(tx, Product); }
  private get m() { return this.tx.manager; }

  // ---- products ----
  one(id: string) { return this.repo.findOneBy({ id, removedAt: IsNull() }); }
  /** Two people cannot change the same product at the same moment. */
  locked(id: string) { return this.repo.findOne({ where: { id, removedAt: IsNull() }, lock: { mode: 'pessimistic_write' } }); }
  async create(p: Partial<Product>) { return (await this.repo.insert(p)).identifiers[0].id as string; }
  update(id: string, change: Partial<Product>) { return this.repo.update({ id }, change); }
  /** Live products, and those waiting to become live (SUB-03). */
  countActive(storeId: string, exceptId: string) { return this.repo.countBy({ storeId, removedAt: IsNull(), status: In([ProductStatus.Live, ProductStatus.Waiting]), id: Not(exceptId) }); }
  /** Hides live products above the limit, the least sold first, and takes back the ones that wait and do not fit any more (D15). */
  async keepBest(storeId: string, limit: number) {
    const over = await this.query<{ id: string; status: string }>(`SELECT id, status FROM (SELECT id, status, row_number() OVER (ORDER BY status = 'live' DESC, sold_count DESC, published_at, id) AS n
      FROM products WHERE store_id = $1 AND removed_at IS NULL AND status IN ('live','waiting')) x WHERE n > $2 ORDER BY id`, [storeId, limit]);
    for (const p of over) {
      await this.locked(p.id);
      const live = p.status === 'live';
      await this.repo.update({ id: p.id }, { status: live ? ProductStatus.Hidden : ProductStatus.Draft });
      if (!live) await this.query(`UPDATE product_changes SET status = 'withdrawn' WHERE product_id = $1 AND status = 'waiting'`, [p.id]);
    }
    return over.length;
  }
  sellerList(storeId: string, f: SellerProductFilterDto) { return sellerProductList(this.repo, storeId, f); }
  sellerCounts(storeId: string) { return sellerProductCounts(this.repo, storeId); }

  /** In the same order as the IDs. One query after the other, because this also runs inside a transaction. */
  async full(ids: string[]): Promise<FullProduct[]> {
    if (!ids.length) return [];
    const where = { productId: In(ids) };
    const products = await this.repo.findBy({ id: In(ids) });
    const texts = await this.m.findBy(ProductTranslation, where);
    const images = await this.m.find(ProductImage, { where: { ...where, position: Not(IsNull()) }, order: { position: 'ASC' } });
    const variants = await this.m.find(ProductVariant, { where: { ...where, removedAt: IsNull() }, order: { position: 'ASC' } });
    const tiers = await this.m.find(PriceTier, { where, order: { minQty: 'ASC' } });
    const rules = await this.m.findBy(ProductAvailability, where);
    const of = <T extends { productId: string }>(rows: T[], id: string) => rows.filter((r) => r.productId === id);
    return ids.flatMap((id) => {
      const p = products.find((x) => x.id === id);
      return p ? [{ ...p, texts: Object.fromEntries(of(texts, id).map((t) => [t.language, { name: t.name, description: t.description }])), images: of(images, id), variants: of(variants, id), tiers: of(tiers, id), availability: of(rules, id)[0] }] : [];
    });
  }

  // ---- what an administrator checks ----
  async setContent(productId: string, c: Content) {
    await this.repo.update({ id: productId }, { categoryId: c.categoryId, searchText: Object.values(c.texts).map((t) => `${t.name} ${t.description}`).join(' ').toLowerCase() });
    await this.m.delete(ProductTranslation, { productId });
    await this.m.insert(ProductTranslation, Object.entries(c.texts).map(([language, t]) => ({ productId, language: language as never, ...t })));
    await this.m.update(ProductImage, { productId }, { position: null });
    for (const [position, id] of c.images.entries()) await this.m.update(ProductImage, { id, productId }, { position });
  }

  // ---- photos ----
  countImages(productId: string) { return this.m.countBy(ProductImage, { productId }); }
  addImage(productId: string, fileKey: string) { return this.m.save(ProductImage, { productId, fileKey, position: null }); }
  imagesById(productId: string, ids: string[]) { return this.m.findBy(ProductImage, { productId, id: In(ids) }); }
  /** Photos that nobody used for a day, and that no waiting change needs. */
  async deleteUnusedImages(): Promise<string[]> {
    const [rows] = await this.m.query(`DELETE FROM product_images i WHERE i.position IS NULL AND i.created_at < now() - interval '1 day'
      AND NOT EXISTS (SELECT 1 FROM product_changes c WHERE c.product_id = i.product_id AND c.status = 'waiting' AND c.new_values->'images' ? i.id::text) RETURNING i.file_key`);
    return rows.map((r: { file_key: string }) => r.file_key);
  }

  // ---- prices, options, availability ----
  async setTiers(productId: string, tiers: { minQty: number; unitPrice: string }[]) {
    await this.m.delete(PriceTier, { productId });
    if (tiers.length) await this.m.insert(PriceTier, tiers.map((t) => ({ productId, ...t })));
  }
  setAvailability(a: ProductAvailability) { return this.m.upsert(ProductAvailability, a, ['productId']); }
  async addVariant(v: Partial<ProductVariant>) { return (await this.m.insert(ProductVariant, v)).identifiers[0].id as string; }
  updateVariant(id: string, change: Partial<ProductVariant>) { return this.m.update(ProductVariant, { id }, change); }

  // ---- checks ----
  waitingChange(productId: string) { return this.m.findOneBy(ProductChange, { productId, status: ChangeStatus.Waiting }); }
  /** The newest check of each product, for a list. */
  lastChanges(productIds: string[]): Promise<{ productId: string; kind: 'new' | 'edit'; status: ChangeStatus; reason: string | null }[]> {
    return this.query(`SELECT DISTINCT ON (product_id) product_id AS "productId", kind, status, reason FROM product_changes WHERE product_id = ANY ($1) AND status IN ('waiting','approved','rejected') ORDER BY product_id, created_at DESC`, [productIds]);
  }
  lastChange(productId: string) { return this.m.findOne(ProductChange, { where: { productId, status: In([ChangeStatus.Waiting, ChangeStatus.Approved, ChangeStatus.Rejected]) }, order: { createdAt: 'DESC' } }); }
  change(id: string) { return this.m.findOneBy(ProductChange, { id }); }
  addChange(productId: string, kind: 'new' | 'edit', { categoryId, ...newValues }: Content) { return this.m.insert(ProductChange, { productId, kind, categoryId, newValues }); }
  updateChange(id: string, change: Partial<ProductChange>) { return this.m.update(ProductChange, { id }, change as never); }
  checks(f: ChangeFilterDto) { return productCheckList(this.m, f); }
  checkCounts() { return productCheckCounts(this.m); }
}
