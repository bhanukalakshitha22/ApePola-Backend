import { Injectable } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { CatalogFilterDto } from '../dtos/catalog.dto.js';
import { AREAS, type AreaRow, type CatalogRow, catalogSearch, FOUND, ROWS, TOTAL } from '../pipelines/catalog-search.pipeline.js';

@Injectable()
export class CatalogRepository {
  constructor(private readonly tx: TransactionService) {}
  private rows(rest: string, params: unknown[]): Promise<CatalogRow[]> { return this.tx.manager.query(`${ROWS} ${rest}`, params); }

  async search(f: CatalogFilterDto, month: number): Promise<[CatalogRow[], number]> {
    const s = catalogSearch(f, month);
    const found: { id: string; total: number }[] = await this.tx.manager.query(FOUND + s.where + s.order + s.page, s.params);
    // An empty page after the last one still tells the real total.
    if (!found.length) return [[], f.page === 1 ? 0 : (await this.tx.manager.query(TOTAL + s.where, s.params))[0].total];
    const ids = found.map((x) => x.id);
    return [await this.rows('AND p.id = ANY ($1) ORDER BY array_position($1::uuid[], p.id)', [ids]), found[0].total];
  }
  areas(): Promise<AreaRow[]> { return this.tx.manager.query(AREAS); }
  async bySlug(slug: string) { return (await this.rows('AND p.slug = $1', [slug])).at(0); }
  /** The same subcategory first, then the same main category (SRC-05). */
  related(r: CatalogRow, take: number) {
    return this.rows('AND p.id <> $1 AND m.slug = $2 ORDER BY c.slug = $3 DESC, p.published_at DESC, p.id LIMIT $4', [r.id, r.category, r.subcategory, take]);
  }
  favourites(userId: string) { return this.rows('AND EXISTS (SELECT 1 FROM favourites f WHERE f.product_id = p.id AND f.user_id = $1) ORDER BY (SELECT f.created_at FROM favourites f WHERE f.product_id = p.id AND f.user_id = $1) DESC LIMIT 200', [userId]); }
  byVariants(variantIds: string[]) { return this.rows('AND p.id IN (SELECT product_id FROM product_variants WHERE id = ANY ($1) AND removed_at IS NULL)', [variantIds]); }
  async isVisible(id: string) { return (await this.rows('AND p.id = $1', [id])).length > 0; }
  visible(ids: string[]) { return this.rows('AND p.id = ANY ($1) ORDER BY array_position($1::uuid[], p.id)', [ids]); }
  async addRating(id: string, n: number, stars: number) { await this.tx.manager.query('UPDATE products SET review_count = review_count + $2, review_stars = review_stars + $3 WHERE id = $1', [id, n, stars]); }
  async addFavourite(userId: string, productId: string) { await this.tx.manager.query('INSERT INTO favourites (user_id, product_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [userId, productId]); }
  async removeFavourite(userId: string, productId: string) { await this.tx.manager.query('DELETE FROM favourites WHERE user_id = $1 AND product_id = $2', [userId, productId]); }
}
