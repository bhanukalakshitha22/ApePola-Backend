import { FAIR } from '../../../common/ratings.js';
import type { CatalogFilterDto } from '../dtos/catalog.dto.js';
import { LIMITED } from '../services/availability.js';

export type CatalogRow = {
  id: string; subcategory: string; category: string; fresh: boolean; soldCount: number;
  store: { id: string; slug: string; name: string; badge: string; districtId: number; townId: number | null; isClosed: boolean };
};

/**
 * The only place that says which products customers can see: live, not removed, in an open shop, and not in a restricted category (PRD-09).
 * It reads the tables of other modules, because a search must filter and sort in one query. It never changes them.
 */
const VISIBLE = `
FROM products p
JOIN stores s ON s.id = p.store_id AND s.is_active
JOIN districts d ON d.id = s.district_id
JOIN categories c ON c.id = p.category_id AND NOT c.is_restricted
JOIN categories m ON m.id = c.parent_id AND NOT m.is_restricted
JOIN product_availability a ON a.product_id = p.id
CROSS JOIN LATERAL (SELECT min(coalesce(o.price, p.discount_price, p.price)) AS price, sum(o.stock - o.reserved) AS stock FROM product_variants o WHERE o.product_id = p.id AND o.removed_at IS NULL) v
WHERE p.status = 'live' AND p.removed_at IS NULL`;
export const ROWS = `SELECT p.id, c.slug AS subcategory, m.slug AS category, (c.is_fresh OR m.is_fresh) AS fresh, p.sold_count AS "soldCount",
  json_build_object('id', s.id, 'slug', s.slug, 'name', s.name, 'badge', s.badge, 'districtId', s.district_id, 'townId', s.town_id, 'isClosed', s.is_closed) AS store ${VISIBLE}`;
/** Only the IDs, so a search through thousands of products stays fast (QLT-01). */
export const FOUND = `SELECT p.id, count(*) OVER ()::int AS total ${VISIBLE}`;
export const TOTAL = `SELECT count(*)::int AS total ${VISIBLE}`;

export type AreaRow = { districtId: number; category: string; subcategory: string; products: number };
export const AREAS = `SELECT s.district_id AS "districtId", m.slug AS category, c.slug AS subcategory, count(*)::int AS products ${VISIBLE} GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`;

export function catalogSearch(f: CatalogFilterDto, month: number) {
  const params: unknown[] = [];
  const $ = (v: unknown) => `$${params.push(v)}`;
  const where: string[] = [];
  // Every word must be found somewhere: in a name, description, category or shop name (SRC-01).
  for (const word of (f.q ?? '').split(/\s+/).filter(Boolean).slice(0, 6)) {
    const w = $(`%${word.toLowerCase().replace(/[\\%_]/g, '\\$&')}%`);
    where.push(`(p.search_text LIKE ${w} OR concat_ws(' ', s.name, c.name_en, c.name_si, c.name_ta, m.name_en, m.name_si, m.name_ta) ILIKE ${w})`);
  }
  if (f.category) { const x = $(f.category); where.push(`(c.slug = ${x} OR m.slug = ${x})`); }
  if (f.store) where.push(`s.slug = ${$(f.store)}`);
  if (f.provinceId) where.push(`d.province_id = ${$(f.provinceId)}`);
  if (f.districtId) where.push(`s.district_id = ${$(f.districtId)}`);
  if (f.townId) where.push(`s.town_id = ${$(f.townId)}`);
  if (f.minPrice != null) where.push(`v.price >= ${$(f.minPrice)}`);
  if (f.maxPrice != null) where.push(`v.price <= ${$(f.maxPrice)}`);
  if (f.minRating) where.push(`p.review_count > 0 AND p.review_stars::numeric / p.review_count >= ${$(f.minRating)}`);
  if (f.availability === 'on-sale') where.push('p.discount_price IS NOT NULL');
  else if (f.availability) {
    const now = $(month);
    where.push(`NOT s.is_closed AND (a.type <> ALL (${$(LIMITED)}) OR v.stock > 0)
      AND (a.type <> 'season' OR CASE WHEN a.season_from_month <= a.season_to_month THEN ${now}::int BETWEEN a.season_from_month AND a.season_to_month ELSE ${now}::int >= a.season_from_month OR ${now}::int <= a.season_to_month END)
      AND a.type ${f.availability === 'in-stock' ? 'IN' : 'NOT IN'} ('in-stock', 'season')`);
  }
  const order = { newest: 'p.published_at DESC', popular: 'p.sold_count DESC, p.published_at DESC', rating: FAIR('p'), 'price-low': 'v.price ASC', 'price-high': 'v.price DESC' }[f.sort];
  return { params, where: where.map((w) => ` AND ${w}`).join(''), order: ` ORDER BY ${order}, p.id`, page: ` LIMIT ${Number(f.size)} OFFSET ${(f.page - 1) * f.size}` };
}
