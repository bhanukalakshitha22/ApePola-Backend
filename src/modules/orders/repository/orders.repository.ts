import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { OrderFilterDto } from '../dtos/orders.dto.js';
import { Delivery, Order, OrderGift, OrderItem, Suborder, SuborderEvent } from '../models/orders.models.js';

export type Parcel = Suborder & { items: OrderItem[]; delivery: Delivery; events: SuborderEvent[] };
export type FullOrder = Order & { gift: OrderGift | null; parcels: Parcel[] };

@Injectable()
export class OrdersRepository extends BaseRepository<Order> {
  constructor(tx: TransactionService) { super(tx, Order); }
  private get m() { return this.tx.manager; }

  // ---- saving ----
  byKey(userId: string, requestKey: string) { return this.repo.findOneBy({ userId, requestKey }); }
  async unpaid(userId: string) { return (await this.query<{ n: number }>(`SELECT count(DISTINCT o.id)::int AS n FROM orders o JOIN suborders s ON s.order_id = o.id WHERE o.user_id = $1 AND s.status = 'awaiting_payment'`, [userId]))[0].n; }
  async add(o: Partial<Order>) { const { identifiers } = await this.repo.insert(o); return (await this.repo.findOneBy({ id: identifiers[0].id }))!; }
  addGift(g: OrderGift) { return this.m.insert(OrderGift, g); }
  async addParcel(s: Partial<Suborder>, items: Partial<OrderItem>[], d: Partial<Delivery>) {
    const { identifiers } = await this.m.insert(Suborder, s);
    const suborderId = identifiers[0].id as string;
    await this.m.insert(OrderItem, items.map((i) => ({ ...i, suborderId })) as never);
    await this.m.insert(Delivery, { ...d, suborderId });
    return suborderId;
  }
  addEvent(e: Partial<SuborderEvent>) { return this.m.insert(SuborderEvent, e); }
  update(id: string, change: Partial<Order>) { return this.repo.update({ id }, change as never); }
  updateParcel(id: string, change: Partial<Suborder>) { return this.m.update(Suborder, { id }, change); }
  addOpenReturn(id: string, n: 1 | -1) { return this.query('UPDATE suborders SET open_returns = open_returns + $2 WHERE id = $1', [id, n]); }
  updateDelivery(suborderId: string, change: Partial<Delivery>) { return this.m.update(Delivery, { suborderId }, change); }

  // ---- reading ----
  /** Everything that changes an order waits here, so two people never change it together. */
  async locked(id: string) {
    const o = await this.repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    return o && (await this.full([o]))[0];
  }
  byNumber(number: string, userId?: string) { return this.repo.findOneBy({ number, ...(userId && { userId }) }); }
  byId(id: string) { return this.repo.findOneBy({ id }); }
  ofParcels(ids: string[]) { return ids.length ? this.repo.createQueryBuilder('o').where('o.id IN (SELECT order_id FROM suborders WHERE id IN (:...ids))', { ids }).getMany() : Promise.resolve([]); }
  parcel(id: string) { return this.m.findOneBy(Suborder, { id }); }
  ofUser(userId: string, skip: number, take: number) { return this.repo.findAndCount({ where: { userId }, order: { createdAt: 'DESC', id: 'ASC' }, skip, take }); }
  /** Only paid parcels. The seller has nothing to do before that. */
  ofStore(storeId: string, f: OrderFilterDto) {
    const q = this.m.createQueryBuilder(Suborder, 's').where('s.storeId = :storeId AND s.placedAt IS NOT NULL', { storeId });
    if (f.status) q.andWhere('s.status = :status', { status: f.status });
    if (f.q) q.andWhere('s.number LIKE :q', { q: `${f.q}%` });
    return q.orderBy('s.placedAt', 'DESC').addOrderBy('s.id').skip((f.page - 1) * f.size).take(f.size).getManyAndCount();
  }
  async counts(storeId: string) {
    const rows = await this.query<{ status: string; n: number }>('SELECT status, count(*)::int AS n FROM suborders WHERE store_id = $1 AND placed_at IS NOT NULL GROUP BY status', [storeId]);
    return Object.fromEntries(rows.map((r) => [r.status, r.n]));
  }
  all(f: OrderFilterDto) {
    const q = this.repo.createQueryBuilder('o');
    if (f.status) q.andWhere('EXISTS (SELECT 1 FROM suborders s WHERE s.order_id = o.id AND s.status = :status)', { status: f.status });
    if (f.q) q.andWhere('o.number LIKE :q', { q: `${f.q.replace(/-[A-Z]+$/, '')}%` });
    return q.orderBy('o.createdAt', 'DESC').addOrderBy('o.id').skip((f.page - 1) * f.size).take(f.size).getManyAndCount();
  }
  async full(orders: Order[]): Promise<FullOrder[]> {
    const ids = orders.map((o) => o.id);
    const parcels = await this.m.find(Suborder, { where: { orderId: In(ids) }, order: { number: 'ASC' } });
    const parcelIds = parcels.map((s) => s.id);
    const gifts = await this.m.findBy(OrderGift, { orderId: In(ids) });
    const items = await this.m.find(OrderItem, { where: { suborderId: In(parcelIds) }, order: { id: 'ASC' } });
    const deliveries = await this.m.findBy(Delivery, { suborderId: In(parcelIds) });
    const events = await this.m.find(SuborderEvent, { where: { suborderId: In(parcelIds) }, order: { createdAt: 'ASC' } });
    return orders.map((o) => ({
      ...o, gift: gifts.find((g) => g.orderId === o.id) ?? null,
      parcels: parcels.filter((s) => s.orderId === o.id).map((s) => ({ ...s, items: items.filter((i) => i.suborderId === s.id), delivery: deliveries.find((d) => d.suborderId === s.id)!, events: events.filter((e) => e.suborderId === s.id) })),
    }));
  }

  // ---- the clock ----
  async notPaidInTime() { return (await this.query<{ id: string }>('SELECT id FROM orders WHERE paid_at IS NULL AND pay_before <= now() ORDER BY pay_before LIMIT 500')).map((r) => r.id); }
  async notAnswered(hours: number) { return (await this.query<{ id: string }>(`SELECT id FROM suborders WHERE status = 'placed' AND placed_at <= now() - $1 * interval '1 hour' ORDER BY placed_at LIMIT 500`, [hours])).map((r) => r.id); }
  async returnTimeOver() { return (await this.query<{ id: string }>(`SELECT id FROM suborders WHERE status = 'delivered' AND open_returns = 0 AND return_until <= now() ORDER BY return_until LIMIT 500`)).map((r) => r.id); }
}
