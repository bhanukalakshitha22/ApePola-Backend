import type { Repository } from 'typeorm';
import type { UserFilterDto } from '../dtos/users.dto.js';
import type { User } from '../models/user.model.js';

/** The administrator's user list: search by name, email or phone, and by status. */
export function userSearch(repo: Repository<User>, f: UserFilterDto) {
  const q = repo.createQueryBuilder('u');
  if (f.q) {
    // Phones are saved as 9477…, but people write 077 ….
    const digits = f.q.replace(/[\s+-]/g, '');
    q.andWhere(`(u.name ILIKE :q OR u.email ILIKE :q${/^\d{4,}$/.test(digits) ? ' OR u.phone LIKE :phone' : ''})`, { q: `%${f.q.replace(/[\\%_]/g, '\\$&')}%`, phone: `%${digits.replace(/^0/, '')}%` });
  }
  if (f.status === 'suspended') q.andWhere('u.suspendedAt IS NOT NULL');
  if (f.status === 'active') q.andWhere('u.suspendedAt IS NULL AND u.verifiedAt IS NOT NULL');
  if (f.status === 'staff') q.andWhere('EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id)');
  return q.orderBy('u.createdAt', 'DESC').addOrderBy('u.id').skip((f.page - 1) * f.size).take(f.size).getManyAndCount();
}
