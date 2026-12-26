import type { EntityManager } from 'typeorm';
import type { ChangeFilterDto } from '../dtos/products.dto.js';
import { ChangeStatus } from '../enums/products.enums.js';

export type CheckRow = {
  id: string; productId: string; kind: 'new' | 'edit'; categoryId: string; status: ChangeStatus; reason: string | null; newValues: { texts: Record<string, { name: string }>; images: string[] };
  sentAt: Date; reviewedAt: Date | null; shop: string; productStatus: string; photoKey: string | null; total: string;
};
/** Reads the shop's name too, so that one search finds products and shops. Products that wait: the oldest first, so nobody waits too long. Decided ones: the newest first. */
export function productCheckList(m: EntityManager, f: ChangeFilterDto): Promise<CheckRow[]> {
  const waiting = f.status === ChangeStatus.Waiting;
  const params: unknown[] = [f.status, f.size, (f.page - 1) * f.size];
  if (f.q) params.push(`%${f.q.replace(/[\\%_]/g, '\\$&')}%`);
  return m.query(`SELECT c.id, c.product_id AS "productId", c.kind, c.category_id AS "categoryId", c.status, c.reason, c.new_values AS "newValues", c.created_at AS "sentAt", c.reviewed_at AS "reviewedAt", s.name AS shop,
      CASE WHEN p.removed_at IS NULL THEN p.status ELSE 'removed' END AS "productStatus", (SELECT i.file_key FROM product_images i WHERE i.product_id = p.id AND i.id::text = c.new_values->'images'->>0) AS "photoKey", count(*) OVER () AS total
    FROM product_changes c JOIN products p ON p.id = c.product_id JOIN stores s ON s.id = p.store_id
    WHERE c.status = $1 ${f.q ? `AND (s.name ILIKE $4 OR EXISTS (SELECT 1 FROM jsonb_each(c.new_values->'texts') t WHERE t.value->>'name' ILIKE $4))` : ''}
    ORDER BY ${waiting ? 'c.created_at' : 'c.reviewed_at DESC NULLS LAST'}, c.id LIMIT $2 OFFSET $3`, params);
}
/** How many wait for a check, and how many were decided. */
export async function productCheckCounts(m: EntityManager): Promise<Record<string, number>> {
  const rows: { status: string; n: number }[] = await m.query(`SELECT status, count(*)::int AS n FROM product_changes WHERE status IN ('waiting','approved','rejected') GROUP BY status`);
  return Object.fromEntries(rows.map((r) => [r.status, r.n]));
}
