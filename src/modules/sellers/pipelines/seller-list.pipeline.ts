import type { Repository } from 'typeorm';
import type { SellerFilterDto } from '../dtos/sellers.dto.js';
import type { Business } from '../models/sellers.models.js';

/** The administrator's list. The oldest application comes first, so nobody waits too long. */
export function sellerList(repo: Repository<Business>, f: SellerFilterDto) {
  const q = repo.createQueryBuilder('b');
  if (f.status) q.andWhere('b.status = :s', { s: f.status });
  else q.andWhere(`b.status <> 'draft'`);
  if (f.q) q.andWhere('(b.name ILIKE :q OR b.ownerName ILIKE :q)', { q: `%${f.q.replace(/[\\%_]/g, '\\$&')}%` });
  return q.orderBy('b.submittedAt', 'ASC', 'NULLS LAST').addOrderBy('b.id').skip((f.page - 1) * f.size).take(f.size).getManyAndCount();
}
