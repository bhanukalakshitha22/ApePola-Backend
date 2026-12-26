import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { TicketFilterDto } from '../dtos/support.dto.js';
import { TicketList as L } from '../enums/support.enums.js';
import { SupportTicket, TicketFile, TicketMessage } from '../models/support.models.js';

const STAFF_LAST = '(SELECT m.by_staff FROM ticket_messages m WHERE m.ticket_id = t.id ORDER BY m.created_at DESC, m.id LIMIT 1)';
const LISTS: Record<L, string> = {
  [L.Answer]: `t.status <> 'resolved' AND NOT ${STAFF_LAST}`, [L.Waiting]: `t.status <> 'resolved' AND ${STAFF_LAST}`, [L.Escalated]: `t.status = 'escalated'`, [L.Resolved]: `t.status = 'resolved'`,
};

@Injectable()
export class SupportRepository extends BaseRepository<SupportTicket> {
  constructor(tx: TransactionService) { super(tx, SupportTicket); }
  private get m() { return this.tx.manager; }
  async add(t: Partial<SupportTicket>) { const { identifiers } = await this.repo.insert(t); return (await this.byId(identifiers[0].id))!; }
  byId(id: string) { return this.repo.findOneBy({ id }); }
  locked(id: string) { return this.repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }); }
  update(id: string, change: Partial<SupportTicket>) { return this.repo.update({ id }, change); }
  ofUser(userId: string, skip: number, take: number) { return this.repo.findAndCount({ where: { userId }, order: { lastMessageAt: 'DESC', id: 'ASC' }, skip, take }); }
  /** Work that is not finished comes first: the most important, then the oldest. */
  search(f: TicketFilterDto, me: string) {
    const q = this.repo.createQueryBuilder('t');
    if (f.list) q.andWhere(`(${LISTS[f.list]})`);
    if (f.status) q.andWhere('t.status = :s', { s: f.status });
    if (f.priority) q.andWhere('t.priority = :p', { p: f.priority });
    if (f.assigned) q.andWhere(f.assigned === 'me' ? 't.assignedTo = :me' : 't.assignedTo IS NULL', { me });
    if (f.q) q.andWhere('(t.number = :n OR t.subject ILIKE :w OR t.suborderId IN (SELECT id FROM suborders WHERE number = :n))', { n: f.q.toUpperCase(), w: `%${f.q.replace(/[\\%_]/g, '\\$&')}%` });
    return q.addSelect(`CASE WHEN t.status = 'resolved' THEN 3 WHEN t.priority = 'high' THEN 0 WHEN t.priority = 'normal' THEN 1 ELSE 2 END`, 'rank').orderBy('rank', 'ASC').addOrderBy('t.createdAt', 'ASC').addOrderBy('t.id').offset((f.page - 1) * f.size).limit(f.size).getManyAndCount();
  }
  async counts() {
    const [row] = await this.query<Record<L, string>>(`SELECT ${Object.entries(LISTS).map(([k, where]) => `count(*) FILTER (WHERE ${where}) AS ${k}`).join(', ')} FROM support_tickets t`);
    return Object.fromEntries(Object.values(L).map((k) => [k, Number(row[k])]));
  }
  /** Tickets where support wrote the last message. */
  async answered(ids: string[]) { return new Set((await this.query<{ id: string }>(`SELECT t.id FROM support_tickets t WHERE t.id = ANY($1) AND ${STAFF_LAST}`, [ids])).map((r) => r.id)); }
  async addMessage(m: Partial<TicketMessage>, files: { fileKey: string; name: string }[]) {
    const { identifiers } = await this.m.insert(TicketMessage, m);
    if (files.length) await this.m.insert(TicketFile, files.map((f) => ({ ...f, messageId: identifiers[0].id as string })));
  }
  messages(ticketId: string) { return this.m.find(TicketMessage, { where: { ticketId }, order: { createdAt: 'ASC' } }); }
  files(messageIds: string[]) { return this.m.findBy(TicketFile, { messageId: In(messageIds) }); }
}
