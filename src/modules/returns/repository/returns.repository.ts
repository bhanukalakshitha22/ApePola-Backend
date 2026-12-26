import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { ClaimFilterDto, StaffReturnFilterDto } from '../dtos/returns.dto.js';
import { WaitingFor } from '../enums/returns.enums.js';
import { CourierClaim, ReturnEvent, ReturnFile, ReturnRequest } from '../models/returns.models.js';
import { QUIET_DAYS, REPLACED_DAYS } from '../validators/return-rules.js';

type Who = { userId?: string; storeId?: string };
/** The same as `next` in return-views.service.ts. */
const NEXT = `(CASE WHEN r.closed_at IS NOT NULL THEN 'nobody' WHEN r.support_since IS NOT NULL THEN 'support' WHEN r.needs_agreement OR r.replacement_sent_at IS NOT NULL OR (r.status = 'approved' AND r.send_back) THEN 'customer' ELSE 'seller' END)`;

@Injectable()
export class ReturnsRepository extends BaseRepository<ReturnRequest> {
  constructor(tx: TransactionService) { super(tx, ReturnRequest); }
  private get m() { return this.tx.manager; }
  async add(r: Partial<ReturnRequest>) { const { identifiers } = await this.repo.insert(r); return (await this.byId(identifiers[0].id))!; }
  byId(id: string) { return this.repo.findOneBy({ id }); }
  update(id: string, change: Partial<ReturnRequest>) { return this.repo.update({ id }, change); }
  ofParcel(suborderId: string) { return this.repo.findBy({ suborderId }); }
  ofParcels(ids: string[]) { return this.repo.findBy({ suborderId: In(ids) }); }
  /** The newest first. Those that wait for support come oldest first. */
  list(f: StaffReturnFilterDto, who: Who = {}) {
    const q = this.of(who);
    const waiting = f.waiting || f.waitingFor === WaitingFor.Support;
    if (f.status) q.andWhere('r.status = :s', { s: f.status });
    if (f.waitingFor) q.andWhere(`${NEXT} = :next`, { next: f.waitingFor });
    if (f.waiting) q.andWhere(`${NEXT} = 'support'`);
    if (f.q) q.andWhere('(r.number = :q OR r.suborderId IN (SELECT id FROM suborders WHERE number = :q))', { q: f.q.toUpperCase() });
    return q.orderBy(waiting ? 'r.supportSince' : 'r.createdAt', waiting ? 'ASC' : 'DESC').addOrderBy('r.id').skip((f.page - 1) * f.size).take(f.size).getManyAndCount();
  }
  async counts(who: Who = {}) {
    const rows: { next: WaitingFor; n: string }[] = await this.of(who).select(NEXT, 'next').addSelect('count(*)', 'n').groupBy('1').getRawMany();
    return Object.fromEntries(Object.values(WaitingFor).map((x) => [x, Number(rows.find((r) => r.next === x)?.n ?? 0)]));
  }
  private of({ userId, storeId }: Who) {
    const q = this.repo.createQueryBuilder('r').where('true');
    if (userId) q.andWhere('r.userId = :userId', { userId });
    if (storeId) q.andWhere('r.storeId = :storeId', { storeId });
    return q;
  }
  addFiles(returnId: string, bySeller: boolean, keys: string[]) { return this.m.insert(ReturnFile, keys.map((fileKey) => ({ returnId, bySeller, fileKey }))); }
  files(ids: string[]) { return this.m.find(ReturnFile, { where: { returnId: In(ids) }, order: { createdAt: 'ASC' } }); }
  file(returnId: string, id: string) { return this.m.findOneBy(ReturnFile, { returnId, id }); }
  addEvent(e: Partial<ReturnEvent>) { return this.m.insert(ReturnEvent, e); }
  events(ids: string[]) { return this.m.find(ReturnEvent, { where: { returnId: In(ids) }, order: { createdAt: 'ASC' } }); }

  // ---- the clock ----
  async notAnswered() { return (await this.query<{ id: string }>(`SELECT id FROM return_requests WHERE status = 'requested' AND support_since IS NULL AND answer_by <= now() ORDER BY answer_by LIMIT 500`)).map((r) => r.id); }
  async quiet() { return (await this.query<{ id: string }>(`SELECT id FROM return_requests WHERE closed_at IS NULL AND support_since IS NULL AND replacement_sent_at IS NULL AND answered_at <= now() - $1 * interval '1 day' LIMIT 500`, [QUIET_DAYS])).map((r) => r.id); }
  async replaced() { return (await this.query<{ id: string }>(`SELECT id FROM return_requests WHERE closed_at IS NULL AND support_since IS NULL AND replacement_sent_at <= now() - $1 * interval '1 day' LIMIT 500`, [REPLACED_DAYS])).map((r) => r.id); }

  // ---- claims ----
  addClaim(c: Partial<CourierClaim>) { return this.m.insert(CourierClaim, c); }
  claimsOf(ids: string[]) { return this.m.findBy(CourierClaim, { returnId: In(ids) }); }
  lockedClaim(id: string) { return this.m.findOne(CourierClaim, { where: { id }, lock: { mode: 'pessimistic_write' } }); }
  updateClaim(id: string, change: Partial<CourierClaim>) { return this.m.update(CourierClaim, { id }, change); }
  claims(f: ClaimFilterDto) { return this.m.findAndCount(CourierClaim, { where: f.status ? { status: f.status } : {}, order: { createdAt: 'ASC', id: 'ASC' }, skip: (f.page - 1) * f.size, take: f.size }); }
}
