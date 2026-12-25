import type { Repository } from 'typeorm';
import type { UserFilterDto } from '../dtos/users.dto.js';
import type { User } from '../models/user.model.js';

/** The administrator's user list: search by name, email or phone, and by status. */
export function userSearch(repo: Repository<User>, f: UserFilterDto) {
  const q = repo.createQueryBuilder('u');
  if (f.q) q.andWhere('(u.name ILIKE :q OR u.email ILIKE :q OR u.phone LIKE :q)', { q: `%${f.q.replace(/[\\%_]/g, '\\$&')}%` });
  if (f.status === 'suspended') q.andWhere('u.suspendedAt IS NOT NULL');
  if (f.status === 'active') q.andWhere('u.suspendedAt IS NULL AND u.verifiedAt IS NOT NULL');
  return q.orderBy('u.createdAt', 'DESC').addOrderBy('u.id').skip((f.page - 1) * f.size).take(f.size).getManyAndCount();
}
