/**
 * Reports read the tables of many modules, and never change them.
 * They count parcels by the day they were paid. Sales leave out cancelled parcels, and take away refunds that the seller paid.
 * `$1` and `$2` are the first and the last day in Sri Lanka.
 */
const PAID = (p = 's') => `${p}.placed_at >= $1::date::timestamp AT TIME ZONE 'Asia/Colombo' AND ${p}.placed_at < ($2::date + 1)::timestamp AT TIME ZONE 'Asia/Colombo'`;
const BACK = `LEFT JOIN LATERAL (SELECT coalesce(-sum(e.amount) FILTER (WHERE e.type = 'refund'), 0) AS products, coalesce(sum(e.amount) FILTER (WHERE e.type = 'refund_commission'), 0) AS commission
  FROM ledger_entries e WHERE e.suborder_id = s.id AND e.type LIKE 'refund%') b ON true`;
const N = `(s.status <> 'cancelled')`;
const m = (x: string) => `coalesce(${x}, 0)::numeric(14,2)`;

export const SELLER_TOTALS = `SELECT count(*) FILTER (WHERE ${N})::int AS orders, count(*) FILTER (WHERE NOT ${N})::int AS cancelled,
  ${m(`sum(s.products_total) FILTER (WHERE ${N})`)} AS "soldBefore", ${m('sum(b.products)')} AS refunds, ${m(`sum(s.products_total - b.products) FILTER (WHERE ${N})`)} AS sales,
  ${m(`sum(s.delivery_charge) FILTER (WHERE ${N})`)} AS delivery, ${m(`sum(s.commission - b.commission) FILTER (WHERE ${N})`)} AS commission
  FROM suborders s ${BACK} WHERE s.store_id = $3 AND ${PAID()}`;
export const SELLER_DAYS = `SELECT to_char(s.placed_at AT TIME ZONE 'Asia/Colombo', 'YYYY-MM-DD') AS day, count(*)::int AS orders, ${m('sum(s.products_total - b.products)')} AS sales
  FROM suborders s ${BACK} WHERE s.store_id = $3 AND ${N} AND ${PAID()} GROUP BY 1 ORDER BY 1`;
export const BEST_SELLERS = `SELECT i.product_id AS "productId", sum(i.quantity)::int AS quantity, ${m('sum(i.line_total)')} AS sales
  FROM suborders s JOIN order_items i ON i.suborder_id = s.id WHERE s.store_id = $3 AND ${N} AND ${PAID()} GROUP BY 1 ORDER BY 2 DESC, 3 DESC, 1 LIMIT 10`;
/** Now, not in the period. */
export const PENDING = `SELECT status, count(*)::int AS n FROM suborders WHERE store_id = $1 AND status IN ('placed','preparing','ready_for_pickup','out_for_delivery','delivery_failed') GROUP BY status`;
export const LOW_STOCK = `SELECT p.id AS "productId", v.name AS option, v.stock - v.reserved AS free, v.low_stock_level AS level FROM products p JOIN product_availability a ON a.product_id = p.id JOIN product_variants v ON v.product_id = p.id AND v.removed_at IS NULL
  WHERE p.store_id = $1 AND p.status = 'live' AND p.removed_at IS NULL AND a.type IN ('in-stock','weekly','season') AND v.stock - v.reserved <= v.low_stock_level ORDER BY 3, 1 LIMIT 50`;
export const STATEMENT = `SELECT to_char(e.created_at AT TIME ZONE 'Asia/Colombo', 'YYYY-MM-DD HH24:MI') AS at, e.reference, e.type, e.amount, CASE WHEN h.suborder_id IS NOT NULL AND h.released_at IS NULL THEN 'pending' ELSE 'available' END AS state
  FROM ledger_entries e LEFT JOIN ledger_holds h ON h.suborder_id = e.suborder_id WHERE e.store_id = $3 AND e.created_at >= $1::date::timestamp AT TIME ZONE 'Asia/Colombo' AND e.created_at < ($2::date + 1)::timestamp AT TIME ZONE 'Asia/Colombo'
  ORDER BY e.created_at, e.id LIMIT 100000`;

export const ADMIN_TOTALS = `SELECT count(DISTINCT s.order_id)::int AS orders, count(*)::int AS parcels, count(*) FILTER (WHERE NOT ${N})::int AS cancelled,
  count(*) FILTER (WHERE EXISTS (SELECT 1 FROM return_requests r WHERE r.suborder_id = s.id AND r.status = 'refunded'))::int AS refunded,
  ${m(`sum(s.products_total - b.products) FILTER (WHERE ${N})`)} AS sales, ${m(`sum(s.delivery_charge) FILTER (WHERE ${N})`)} AS delivery, ${m(`sum(s.commission - b.commission) FILTER (WHERE ${N})`)} AS commission,
  ${m(`sum(s.products_discount + s.delivery_discount) FILTER (WHERE ${N})`)} AS discounts, count(DISTINCT s.store_id) FILTER (WHERE ${N})::int AS sellers, count(DISTINCT o.user_id) FILTER (WHERE ${N})::int AS customers
  FROM suborders s JOIN orders o ON o.id = s.order_id ${BACK} WHERE ${PAID()}`;
export const ADMIN_DAYS = `SELECT to_char(s.placed_at AT TIME ZONE 'Asia/Colombo', 'YYYY-MM-DD') AS day, count(DISTINCT s.order_id)::int AS orders, ${m('sum(s.products_total - b.products)')} AS sales, ${m('sum(s.commission - b.commission)')} AS commission
  FROM suborders s ${BACK} WHERE ${N} AND ${PAID()} GROUP BY 1 ORDER BY 1`;
/** The district of the customer. For a pickup, the district of the pickup place. */
export const BY_DISTRICT = `SELECT d.id AS "districtId", d.name_en AS name, count(*)::int AS parcels, ${m('sum(s.products_total - b.products)')} AS sales
  FROM suborders s JOIN orders o ON o.id = s.order_id JOIN deliveries x ON x.suborder_id = s.id LEFT JOIN pickup_locations l ON l.id = x.pickup_location_id JOIN districts d ON d.id = coalesce(l.district_id, o.district_id) ${BACK}
  WHERE ${N} AND ${PAID()} GROUP BY 1, 2 ORDER BY 4 DESC, 2`;
/** Refunds are taken from the product that came back. */
export const BY_CATEGORY = `SELECT m.slug, m.name_en AS name, sum(i.quantity)::int AS quantity, ${m('sum(i.line_total - coalesce(r.back, 0))')} AS sales
  FROM suborders s JOIN order_items i ON i.suborder_id = s.id JOIN products p ON p.id = i.product_id JOIN categories c ON c.id = p.category_id JOIN categories m ON m.id = c.parent_id
  LEFT JOIN LATERAL (SELECT sum(q.seller_products) AS back FROM return_requests q WHERE q.order_item_id = i.id AND q.status = 'refunded' AND q.fault IS DISTINCT FROM 'courier') r ON true
  WHERE ${N} AND ${PAID()} GROUP BY 1, 2 ORDER BY 4 DESC, 2`;
export const COMMISSIONS = `SELECT to_char(s.placed_at AT TIME ZONE 'Asia/Colombo', 'YYYY-MM-DD HH24:MI') AS at, s.number, t.name AS shop, s.status, s.products_total AS products, s.commission_rate AS rate, s.commission, b.commission::numeric(12,2) AS back, (s.commission - b.commission)::numeric(12,2) AS net
  FROM suborders s JOIN stores t ON t.id = s.store_id ${BACK} WHERE ${N} AND ${PAID()} ORDER BY s.placed_at, s.number LIMIT 100000`;
