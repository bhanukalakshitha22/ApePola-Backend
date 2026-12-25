import { ACTIVE, NOT_BLOCKED, VISIBLE_OFFER } from '../../b2b/services/active-business.js';

export type SupplierRow = { id: string; storeId: string; districtId: number; categoryIds: string[]; products: { name: string; categoryId: string }[] | null; offers: { names: string[]; unit: string; capacity: number | null }[] | null };

/** Suppliers in these categories, with everything they sell there. It reads tables of other modules in one query, and never changes them. */
export const SUPPLIERS = `SELECT b.id, s.id AS "storeId", b.district_id AS "districtId", ARRAY(SELECT category_id FROM business_categories bc WHERE bc.business_id = b.id) AS "categoryIds",
  (SELECT json_agg(json_build_object('name', t.name, 'categoryId', c.parent_id)) FROM products p JOIN categories c ON c.id = p.category_id AND c.parent_id = ANY ($1) JOIN product_translations t ON t.product_id = p.id WHERE p.store_id = s.id AND p.status = 'live' AND p.removed_at IS NULL) AS products,
  (SELECT json_agg(json_build_object('names', CASE WHEN o.product_id IS NULL THEN json_build_array(o.name) ELSE (SELECT json_agg(t.name) FROM product_translations t WHERE t.product_id = o.product_id) END, 'unit', coalesce(p.unit, o.unit), 'capacity', o.monthly_capacity))
    FROM wholesale_offers o LEFT JOIN products p ON p.id = o.product_id WHERE o.business_id = b.id AND ${VISIBLE_OFFER}) AS offers
FROM businesses b JOIN stores s ON s.business_id = b.id
WHERE ($2::uuid IS NULL OR b.id = $2) AND ($3::uuid IS NULL OR (b.id <> $3 AND ${NOT_BLOCKED('b.id', '$3')})) AND EXISTS (SELECT 1 FROM business_categories bc WHERE bc.business_id = b.id AND bc.category_id = ANY ($1)) AND ${ACTIVE}`;

/** Open, from a buyer with an active plan (B2B-23). "r" is the table "buying_requirements". */
const OPEN = `r.closed_at IS NULL AND r.closes_on >= (now() AT TIME ZONE 'Asia/Colombo')::date AND EXISTS (SELECT 1 FROM businesses b WHERE b.id = r.business_id AND ${ACTIVE})`;
export const IS_OPEN = `SELECT r.id FROM buying_requirements r WHERE r.id = $1 AND ${OPEN}`;
export const FOR_SUPPLIER = `SELECT r.id FROM buying_requirements r WHERE r.category_id = ANY ($2) AND r.business_id <> $1 AND ${OPEN} AND ${NOT_BLOCKED('r.business_id', '$1')}
  AND NOT EXISTS (SELECT 1 FROM requirement_matches m WHERE m.requirement_id = r.id AND m.business_id = $1 AND m.not_interested_at IS NOT NULL) ORDER BY r.created_at DESC, r.id LIMIT 500`;
