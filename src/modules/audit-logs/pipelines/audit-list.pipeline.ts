import type { Repository } from 'typeorm';
import type { AuditFilterDto } from '../dtos/audit-filter.dto.js';
import type { AuditLog } from '../models/audit-log.model.js';

/** The record of actions, the newest first. `q` is the name or email of the person who did it. Days are days in Sri Lanka. */
export function auditList(repo: Repository<AuditLog>, f: AuditFilterDto) {
  const q = repo.createQueryBuilder('a');
  if (f.entityType) q.andWhere('a.entityType = :type', { type: f.entityType });
  if (f.entityId) q.andWhere('a.entityId = :id', { id: f.entityId });
  if (f.q) q.andWhere('EXISTS (SELECT 1 FROM users u WHERE u.id = a.user_id AND (u.name ILIKE :q OR u.email ILIKE :q))', { q: `%${f.q.replace(/[\\%_]/g, '\\$&')}%` });
  if (f.from) q.andWhere(`a.createdAt >= CAST(:from AS date)::timestamp AT TIME ZONE 'Asia/Colombo'`, { from: f.from });
  if (f.to) q.andWhere(`a.createdAt < (CAST(:to AS date) + 1)::timestamp AT TIME ZONE 'Asia/Colombo'`, { to: f.to });
  return q.orderBy('a.createdAt', 'DESC').addOrderBy('a.id').skip((f.page - 1) * f.size).take(f.size).getManyAndCount();
}

const name = (table: string, column = 'name') => `(SELECT x.${column} FROM ${table} x WHERE x.id = a.entity_id::uuid)`;
/** Who did it, and the name or number of the thing that changed. For staff to read, so it is the name of today. */
export const AUDIT_NAMES = `SELECT a.id, u.name AS "byName", CASE a.entity_type
    WHEN 'user' THEN ${name('users')} WHEN 'business' THEN ${name('businesses')} WHEN 'store' THEN ${name('stores')} WHEN 'courier' THEN ${name('couriers')}
    WHEN 'category' THEN ${name('categories', 'name_en')} WHEN 'payment' THEN ${name('payments', 'reference')} WHEN 'refund' THEN ${name('refunds', 'number')}
    WHEN 'payout' THEN ${name('payouts', 'number')} WHEN 'return' THEN ${name('return_requests', 'number')} WHEN 'ticket' THEN ${name('support_tickets', 'number')}
    WHEN 'product' THEN (SELECT t.name FROM product_translations t WHERE t.product_id = a.entity_id::uuid ORDER BY array_position(ARRAY['en','si','ta'], t.language) LIMIT 1)
    WHEN 'commission_rate' THEN (SELECT s.name FROM commission_rates r JOIN stores s ON s.id = r.store_id WHERE r.id = a.entity_id::uuid)
    WHEN 'policy_page' THEN a.entity_id END AS about
  FROM audit_log a LEFT JOIN users u ON u.id = a.user_id WHERE a.id = ANY($1::uuid[])`;
