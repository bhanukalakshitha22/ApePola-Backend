import type { DirectoryDto } from '../dtos/b2b.dto.js';
import { ACTIVE, NOT_BLOCKED, VISIBLE_OFFER } from '../services/active-business.js';

export type BusinessCard = {
  id: string; name: string; type: string; about: string | null; districtId: number; badge: 'none' | 'identity' | 'business'; storeSlug: string | null; logoKey: string | null; categoryIds: string[]; rating: string | null; reviews: number; total: number;
};
/** The badge of a business without a shop follows from its approved documents, like the badge of a shop (SEL-09). */
const CARD = `SELECT b.id, b.name, coalesce(pr.type, 'other') AS type, pr.about, b.district_id AS "districtId", s.slug AS "storeSlug", s.logo_key AS "logoKey",
  coalesce(s.badge, CASE WHEN EXISTS (SELECT 1 FROM business_documents d WHERE d.business_id = b.id AND d.type = 'br' AND d.status = 'approved') THEN 'business' WHEN EXISTS (SELECT 1 FROM business_documents d WHERE d.business_id = b.id AND d.type = 'nic' AND d.status = 'approved') THEN 'identity' ELSE 'none' END) AS badge,
  ARRAY(SELECT category_id FROM business_categories bc WHERE bc.business_id = b.id) AS "categoryIds", round(r.stars::numeric / nullif(r.n, 0), 1)::text AS rating, r.n AS reviews, count(*) OVER ()::int AS total
FROM businesses b LEFT JOIN b2b_profiles pr ON pr.business_id = b.id LEFT JOIN stores s ON s.business_id = b.id
CROSS JOIN LATERAL (SELECT count(*)::int AS n, coalesce(sum(rating), 0)::int AS stars FROM business_reviews br WHERE br.about_business_id = b.id AND br.hidden_at IS NULL) r`;

/** Reads tables of other modules, because a search must filter and sort in one query. It never changes them. */
export function directory(f: DirectoryDto, me: string) {
  const params: unknown[] = [me];
  const $ = (v: unknown) => `$${params.push(v)}`;
  const where = [ACTIVE, 'b.id <> $1', NOT_BLOCKED('b.id', '$1')];
  for (const word of (f.q ?? '').split(/\s+/).filter(Boolean).slice(0, 6)) {
    const w = $(`%${word.replace(/[\\%_]/g, '\\$&')}%`);
    where.push(`(concat_ws(' ', b.name, pr.about) ILIKE ${w}
      OR EXISTS (SELECT 1 FROM wholesale_offers o WHERE o.business_id = b.id AND ${VISIBLE_OFFER} AND o.name ILIKE ${w})
      OR EXISTS (SELECT 1 FROM products p JOIN product_translations t ON t.product_id = p.id WHERE p.store_id = s.id AND p.status = 'live' AND p.removed_at IS NULL AND t.name ILIKE ${w}))`);
  }
  if (f.category) where.push(`EXISTS (SELECT 1 FROM business_categories bc JOIN categories c ON c.id = bc.category_id WHERE bc.business_id = b.id AND c.slug = ${$(f.category)})`);
  if (f.districtId) where.push(`b.district_id = ${$(f.districtId)}`);
  // The fair score is only for the order (REV-09).
  return { sql: `${CARD} WHERE ${where.join(' AND ')} ORDER BY (40 + r.stars)::numeric / (10 + r.n) DESC, r.n DESC, b.name, b.id LIMIT ${Number(f.size)} OFFSET ${(f.page - 1) * f.size}`, params };
}
/** Also businesses without an active plan, for old conversations and orders. */
export const CARDS = `${CARD} WHERE b.id = ANY ($1)`;
export const IS_ACTIVE = `SELECT b.id FROM businesses b WHERE b.id = ANY ($1) AND ${ACTIVE}`;
export const OFFERS_FOR_OTHERS = `SELECT o.id FROM wholesale_offers o WHERE o.business_id = $1 AND ${VISIBLE_OFFER} ORDER BY o.created_at, o.id`;
