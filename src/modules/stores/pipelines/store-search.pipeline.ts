import type { Repository } from 'typeorm';
import type { StoreFilterDto } from '../dtos/stores.dto.js';
import type { Store } from '../models/store.model.js';

/** Public shop list, by the fair score (REV-09). */
export function storeSearch(repo: Repository<Store>, f: StoreFilterDto) {
  const q = repo.createQueryBuilder('s').where('s.isActive');
  if (f.q) q.andWhere('s.name ILIKE :q', { q: `%${f.q.replace(/[\\%_]/g, '\\$&')}%` });
  if (f.badge) q.andWhere('s.badge = :b', { b: f.badge });
  if (f.provinceId) q.andWhere('s.district_id IN (SELECT id FROM districts WHERE province_id = :p)', { p: f.provinceId });
  if (f.districtId) q.andWhere('s.districtId = :d', { d: f.districtId });
  return q.orderBy('(40.0 + s.reviewStars) / (10 + s.reviewCount)', 'DESC').addOrderBy('s.reviewCount', 'DESC').addOrderBy('s.createdAt', 'DESC').addOrderBy('s.id').skip((f.page - 1) * f.size).take(f.size).getManyAndCount();
}
