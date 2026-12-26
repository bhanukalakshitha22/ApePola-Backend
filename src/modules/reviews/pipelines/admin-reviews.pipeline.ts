import type { ReviewFilterDto } from '../dtos/reviews.dto.js';
import { ReviewState } from '../enums/reviews.enums.js';

/** The open reports of one review, with the name of the person. */
const reports = (column: string) => `(SELECT json_agg(json_build_object('reason', x.reason, 'at', x.created_at, 'by', u.name) ORDER BY x.created_at) FROM review_reports x JOIN users u ON u.id = x.user_id WHERE x.${column} = v.id AND x.resolved_at IS NULL)`;
/** All reviews on one page (REV-06). It reads tables of other modules, because it filters and sorts both kinds together. */
export function adminReviews(f: ReviewFilterDto) {
  const params: unknown[] = [];
  const $ = (v: unknown) => `$${params.push(v)}`;
  const where = ['true'];
  if (f.kind) where.push(`r.kind = ${$(f.kind)}`);
  if (f.stars) where.push(`r.rating = ${$(f.stars)}`);
  if (f.state === ReviewState.Hidden) where.push('r."hiddenAt" IS NOT NULL');
  if (f.state === ReviewState.Visible) where.push('r."hiddenAt" IS NULL');
  if (f.state === ReviewState.Reported) where.push('r.reports IS NOT NULL');
  if (f.q) where.push(`concat_ws(' ', r.text, r.reply, r.about, r.shop, r.writer, r.number) ILIKE ${$(`%${f.q.replace(/[\\%_]/g, '\\$&')}%`)}`);
  return {
    params,
    sql: `SELECT r.*, count(*) OVER ()::int AS total,
      (SELECT json_agg(json_build_object('what', split_part(a.action, '.', 2), 'reason', a.reason, 'at', a.created_at, 'by', u.name) ORDER BY a.created_at) FROM audit_log a JOIN users u ON u.id = a.user_id WHERE a.entity_type = r.kind || '_review' AND a.entity_id = r.id::text) AS decisions FROM (
      SELECT 'customer' AS kind, v.id, v.rating, v.text, v.reply, (SELECT coalesce(max(t.name) FILTER (WHERE t.language = 'en'), max(t.name)) FROM product_translations t WHERE t.product_id = v.product_id) AS about, s.name AS shop, u.name AS writer,
        v.hidden_at AS "hiddenAt", v.hidden_reason AS "hiddenReason", v.created_at AS "createdAt", ${reports('product_review_id')} AS reports, o.number, (SELECT p.slug FROM products p WHERE p.id = v.product_id) AS slug
      FROM product_reviews v JOIN stores s ON s.id = v.store_id JOIN users u ON u.id = v.user_id JOIN suborders o ON o.id = v.suborder_id
      UNION ALL
      SELECT 'business', v.id, v.rating, v.text, v.reply, a.name, NULL, b.name, v.hidden_at, v.hidden_reason, v.created_at,
        ${reports('business_review_id')}, o.number, NULL
      FROM business_reviews v JOIN businesses a ON a.id = v.about_business_id JOIN businesses b ON b.id = v.by_business_id JOIN wholesale_orders o ON o.id = v.order_id) r
      WHERE ${where.join(' AND ')} ORDER BY r."createdAt" DESC, r.id LIMIT ${Number(f.size)} OFFSET ${(f.page - 1) * f.size}`,
  };
}
export const ADMIN_COUNTS = `SELECT (SELECT count(DISTINCT coalesce(product_review_id, business_review_id)) FROM review_reports WHERE resolved_at IS NULL)::int AS reported,
  ((SELECT count(*) FROM product_reviews WHERE hidden_at IS NOT NULL) + (SELECT count(*) FROM business_reviews WHERE hidden_at IS NOT NULL))::int AS hidden,
  ((SELECT count(*) FROM product_reviews) + (SELECT count(*) FROM business_reviews))::int AS "all"`;
/** Products of delivered parcels without a review. */
export const TO_REVIEW = `SELECT DISTINCT ON (s.delivered_at, s.id, i.product_id) s.id AS "parcelId", s.number, i.product_id AS "productId", i.product_name AS name, s.delivered_at AS "deliveredAt"
  FROM orders o JOIN suborders s ON s.order_id = o.id JOIN order_items i ON i.suborder_id = s.id
  WHERE o.user_id = $1 AND s.status IN ('delivered','completed') AND NOT EXISTS (SELECT 1 FROM product_reviews v WHERE v.suborder_id = s.id AND v.product_id = i.product_id)
  ORDER BY s.delivered_at DESC, s.id, i.product_id LIMIT 50`;
