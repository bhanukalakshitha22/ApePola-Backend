import { Injectable } from '@nestjs/common';
import { In, type FindOptionsWhere } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { ClaimFilterDto, ReturnFilterDto, StaffReturnFilterDto } from '../dtos/returns.dto.js';
import { CourierClaim, ReturnEvent, ReturnFile, ReturnRequest } from '../models/returns.models.js';
import { QUIET_DAYS, REPLACED_DAYS } from '../validators/return-rules.js';

@Injectable()
export class ReturnsRepository extends BaseRepository<ReturnRequest> {
  constructor(tx: TransactionService) { super(tx, ReturnRequest); }
  private get m() { return this.tx.manager; }
  async add(r: Partial<ReturnRequest>) { const { identifiers } = await this.repo.insert(r); return (await this.byId(identifiers[0].id))!; }
  byId(id: string) { return this.repo.findOneBy({ id }); }
  update(id: string, change: Partial<ReturnRequest>) { return this.repo.update({ id }, change); }
  ofParcel(suborderId: string) { return this.repo.findBy({ suborderId }); }
  list(where: FindOptionsWhere<ReturnRequest>, f: ReturnFilterDto) {
    return this.repo.findAndCount({ where: { ...where, ...(f.status && { status: f.status }) }, order: { createdAt: 'DESC', id: 'ASC' }, skip: (f.page - 1) * f.size, take: f.size });
  }
  /** Those that wait for support come oldest first. */
  forStaff(f: StaffReturnFilterDto) {
    const q = this.repo.createQueryBuilder('r');
    if (f.status) q.andWhere('r.status = :s', { s: f.status });
    if (f.waiting) q.andWhere('r.supportSince IS NOT NULL AND r.closedAt IS NULL');
    if (f.q) q.andWhere('(r.number = :q OR r.suborderId IN (SELECT id FROM suborders WHERE number = :q))', { q: f.q.toUpperCase() });
    return q.orderBy(f.waiting ? 'r.supportSince' : 'r.createdAt', f.waiting ? 'ASC' : 'DESC').addOrderBy('r.id').skip((f.page - 1) * f.size).take(f.size).getManyAndCount();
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
