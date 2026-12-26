import type { Repository } from 'typeorm';
import type { StaffOrderFilterDto } from '../dtos/orders.dto.js';
import type { Order } from '../models/orders.models.js';

const OPEN = `EXISTS (SELECT 1 FROM suborders s WHERE s.order_id = o.id AND s.status <> 'cancelled')`;
const SHOW = { paid: `o.paidAt IS NOT NULL AND ${OPEN}`, unpaid: `o.paidAt IS NULL AND ${OPEN}`, cancelled: `NOT ${OPEN}` };

/** Every order, for staff. `q` is an order or parcel number, or the name, email or phone of the buyer or the receiver. */
export function staffOrders(repo: Repository<Order>, f: StaffOrderFilterDto) {
  const q = repo.createQueryBuilder('o');
  if (f.show) q.andWhere(SHOW[f.show]);
  if (f.status) q.andWhere('EXISTS (SELECT 1 FROM suborders s WHERE s.order_id = o.id AND s.status = :status)', { status: f.status });
  if (f.q) {
    const text = f.q.replace(/[\\%_]/g, '\\$&');
    const digits = f.q.replace(/[\s+-]/g, '');
    q.andWhere(`(o.number ILIKE :number OR o.receiverName ILIKE :text OR EXISTS (SELECT 1 FROM users u WHERE u.id = o.user_id AND (u.name ILIKE :text OR u.email ILIKE :text))${/^\d{4,}$/.test(digits) ? ' OR o.receiverPhone LIKE :phone OR EXISTS (SELECT 1 FROM users u WHERE u.id = o.user_id AND u.phone LIKE :phone)' : ''})`,
      { number: `${text.replace(/-[A-Za-z]+$/, '')}%`, text: `%${text}%`, phone: `%${digits.replace(/^0/, '')}%` });
  }
  return q.orderBy('o.createdAt', 'DESC').addOrderBy('o.id').skip((f.page - 1) * f.size).take(f.size).getManyAndCount();
}
