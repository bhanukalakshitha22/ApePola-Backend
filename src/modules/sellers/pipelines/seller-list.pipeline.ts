import type { Repository } from 'typeorm';
import type { SellerFilterDto } from '../dtos/sellers.dto.js';
import type { Business } from '../models/sellers.models.js';

const PENDING = `EXISTS (SELECT 1 FROM business_documents d WHERE d.business_id = b.id AND d.status = 'pending')`;
/** An approved business comes back to "open" when its owner sends a new document (SEL-12). */
const OPEN = `(b.status IN ('submitted', 'under_review') OR (b.status = 'approved' AND ${PENDING}))`;

/** The administrator's list. In "open", the oldest comes first, so nobody waits too long. The others start with the newest. */
export function sellerList(repo: Repository<Business>, f: SellerFilterDto) {
  const q = repo.createQueryBuilder('b').where(`b.status <> 'draft'`);
  if (f.status) q.andWhere('b.status = :s', { s: f.status });
  if (f.list === 'open') q.andWhere(OPEN);
  else if (f.list) q.andWhere('b.status = :list', { list: f.list });
  if (f.q) q.andWhere('(b.name ILIKE :q OR b.ownerName ILIKE :q)', { q: `%${f.q.replace(/[\\%_]/g, '\\$&')}%` });
  return q.orderBy('b.submittedAt', !f.list || f.list === 'open' ? 'ASC' : 'DESC', 'NULLS LAST').addOrderBy('b.id').skip((f.page - 1) * f.size).take(f.size).getManyAndCount();
}
export async function sellerCounts(repo: Repository<Business>): Promise<Record<string, number>> {
  const [row] = await repo.query(`SELECT count(*) FILTER (WHERE ${OPEN})::int AS open, count(*) FILTER (WHERE b.status = 'more_info')::int AS more_info,
    count(*) FILTER (WHERE b.status = 'approved')::int AS approved, count(*) FILTER (WHERE b.status = 'rejected')::int AS rejected FROM businesses b`);
  return row;
}
