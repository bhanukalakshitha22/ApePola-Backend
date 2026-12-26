import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { fileName, type SentFile } from '../../../common/files.js';
import { type PageDto, paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { RateLimitService } from '../../../services/redis/rate-limit.service.js';
import { StorageService } from '../../../services/storage/storage.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { OrdersService } from '../../orders/services/orders.service.js';
import { StaffRole } from '../../roles/enums/staff-role.enum.js';
import { RolesService } from '../../roles/services/roles.service.js';
import { LedgerService } from '../../settlements/services/ledger.service.js';
import { UsersService } from '../../users/services/users.service.js';
import type { HandleTicketDto, MessageDto, NewTicketDto, TicketFilterDto } from '../dtos/support.dto.js';
import { DISPUTES, TicketStatus as S } from '../enums/support.enums.js';
import type { SupportTicket } from '../models/support.models.js';
import { SupportRepository } from '../repository/support.repository.js';

/** Questions and problems of customers and sellers (SUP). */
@Injectable()
export class SupportService {
  constructor(
    private readonly tickets: SupportRepository, private readonly orders: OrdersService, private readonly ledger: LedgerService, private readonly users: UsersService, private readonly roles: RolesService,
    private readonly notifications: NotificationsService, private readonly audit: AuditLogsService, private readonly limit: RateLimitService, private readonly storage: StorageService, private readonly tx: TransactionService,
  ) {}

  async open(userId: string, d: NewTicketDto, files: SentFile[] = []) {
    const side = d.parcelId ? (await this.orders.parcelOf(userId, d.parcelId)).side : null;
    await this.limit.hit(`ticket:${userId}`, 20, 24 * 3600);
    const id = await this.withFiles(files, async (saved) => {
      const t = await this.tickets.add({ userId, suborderId: d.parcelId ?? null, asSeller: side === 'seller', type: d.type, subject: d.subject });
      await this.tickets.addMessage({ ticketId: t.id, userId, byStaff: false, text: d.text }, saved);
      await this.hold(t);
      await this.notifications.notifyStaff('support', E.NewTicket, { number: t.number, subject: t.subject });
      return t.id;
    });
    return this.one(userId, id);
  }
  async mine(userId: string, p: PageDto) { const [rows, total] = await this.tickets.ofUser(userId, (p.page - 1) * p.size, p.size); return paged(await this.heads(rows), total, p); }
  async one(userId: string, id: string) { return this.full(await this.ofUser(userId, id), false); }
  /** A new message opens a resolved ticket again. */
  async write(userId: string, id: string, d: MessageDto, files: SentFile[] = []) {
    await this.ofUser(userId, id);
    await this.limit.hit(`ticket-message:${userId}`, 60, 3600);
    await this.withFiles(files, async (saved) => {
      const t = (await this.tickets.locked(id))!;
      await this.tickets.addMessage({ ticketId: id, userId, byStaff: false, text: d.text }, saved);
      const again = t.status === S.Resolved;
      await this.tickets.update(id, { lastMessageAt: new Date(), ...(again && { status: S.Open, resolvedAt: null }) });
      if (again) await this.hold(t);
      const data = { number: t.number, subject: t.subject };
      if (t.assignedTo) await this.notifications.notify(t.assignedTo, E.NewTicket, data);
      else if (again) await this.notifications.notifyStaff('support', E.NewTicket, data);
    });
    return this.one(userId, id);
  }
  async file(userId: string, id: string, fileId: string) { await this.ofUser(userId, id); return this.link(id, fileId); }

  // ---- staff ----
  async search(me: string, f: TicketFilterDto) { const [rows, total] = await this.tickets.search(f, me); return { ...paged(await this.heads(rows, true), total, f), counts: await this.tickets.counts() }; }
  async officers() {
    const ids = new Set([...(await this.roles.with(StaffRole.Support)), ...(await this.roles.with(StaffRole.Admin))]);
    const all = [];
    for (const id of ids) all.push({ id, name: (await this.users.find(id))!.name });
    return all.toSorted((a, b) => a.name.localeCompare(b.name));
  }
  async forStaff(id: string) { return this.full(await this.need(id), true); }
  async link(id: string, fileId: string) {
    const f = (await this.tickets.files((await this.tickets.messages(id)).map((m) => m.id))).find((x) => x.id === fileId);
    if (!f) throw this.missing();
    return { ...(await this.storage.privateLink(f.fileKey)), name: f.name };
  }
  /** The first one who answers gets the ticket. */
  async reply(by: string, id: string, d: MessageDto, files: SentFile[] = []) {
    this.notMine(by, await this.need(id));
    await this.withFiles(files, async (saved) => {
      const t = (await this.tickets.locked(id))!;
      await this.tickets.addMessage({ ticketId: id, userId: by, byStaff: true, text: d.text }, saved);
      await this.tickets.update(id, { lastMessageAt: new Date(), ...(!t.assignedTo && { assignedTo: by }), ...(t.status === S.Open && { status: S.InProgress }) });
      await this.notifications.notify(t.userId, E.TicketReply, { number: t.number, subject: t.subject });
    });
    return this.forStaff(id);
  }
  async handle(by: string, id: string, d: HandleTicketDto) {
    if (d.assignedTo && !(await this.roles.of(d.assignedTo)).some((r) => r === 'support' || r === 'admin')) throw new BadRequestException({ code: 'NOT_STAFF', message: 'This person is not in the support team.' });
    await this.tx.run(async () => {
      const t = await this.tickets.locked(id);
      if (!t) throw this.missing();
      this.notMine(by, t);
      if (d.assignedTo === t.userId) throw new ForbiddenException({ code: 'OWN_TICKET', message: 'Someone else must handle this ticket.' });
      const change: Partial<SupportTicket> = { ...(d.priority && { priority: d.priority }), ...(d.assignedTo && { assignedTo: d.assignedTo }), ...(d.status && { status: d.status, resolvedAt: d.status === S.Resolved ? new Date() : null }) };
      if (!Object.keys(change).length) return;
      await this.tickets.update(id, change);
      await this.audit.record(by, 'ticket.handle', 'ticket', id, [d.status, d.priority, d.assignedTo].filter(Boolean).join(' '));
      if (d.status === S.Resolved && t.status !== S.Resolved) await this.ledger.disputeOver(id);
      if (d.status && d.status !== S.Resolved && t.status === S.Resolved) await this.hold(t);
      const data = { number: t.number, subject: t.subject };
      if (d.status === S.Escalated && t.status !== S.Escalated) await this.notifications.notifyStaff('admin', E.NewTicket, data);
      if (d.assignedTo && d.assignedTo !== by && d.assignedTo !== t.assignedTo) await this.notifications.notify(d.assignedTo, E.NewTicket, data);
    });
    return this.forStaff(id);
  }

  // ---- helpers ----
  /** Only a customer's dispute holds the money. A seller would only hold their own. */
  private async hold(t: SupportTicket) { if (t.suborderId && !t.asSeller && DISPUTES.includes(t.type)) await this.ledger.dispute(t.suborderId, t.id); }
  private async ofUser(userId: string, id: string) {
    const t = await this.need(id);
    if (t.userId !== userId) throw this.missing();
    return t;
  }
  private async need(id: string) {
    const t = await this.tickets.byId(id);
    if (!t) throw this.missing();
    return t;
  }
  private async withFiles<T>(files: SentFile[], work: (saved: { fileKey: string; name: string }[]) => Promise<T>) {
    const saved: { fileKey: string; name: string }[] = [];
    try {
      for (const f of files) saved.push({ fileKey: await this.storage.save('private', 'tickets', f, 'document'), name: fileName(f.name) });
      return await this.tx.run(() => work(saved));
    } catch (e) {
      for (const f of saved) await this.storage.remove('private', f.fileKey);
      throw e;
    }
  }
  private async heads(rows: SupportTicket[], staff = false) {
    const parcels = await this.orders.parcels([...new Set(rows.flatMap((t) => t.suborderId ?? []))]);
    const answered = await this.tickets.answered(rows.map((t) => t.id));
    const out = [];
    for (const t of rows) {
      const p = parcels.find((x) => x.id === t.suborderId);
      const user = staff ? (await this.users.find(t.userId))! : null;
      const helper = staff && t.assignedTo ? await this.users.find(t.assignedTo) : null;
      out.push({
        id: t.id, number: t.number, type: t.type, subject: t.subject, status: t.status, priority: t.priority, parcel: p ? { id: p.id, number: p.number } : null, createdAt: t.createdAt, lastMessageAt: t.lastMessageAt, resolvedAt: t.resolvedAt, lastFrom: answered.has(t.id) ? 'support' : staff ? 'user' : 'me',
        ...(user && { from: { id: user.id, name: user.name, email: user.email, phone: user.phone, as: t.asSeller ? 'seller' : 'customer' }, assignedTo: helper && { id: helper.id, name: helper.name } }),
      });
    }
    return out;
  }
  private async full(t: SupportTicket, staff: boolean) {
    const messages = await this.tickets.messages(t.id);
    const files = await this.tickets.files(messages.map((m) => m.id));
    const [head] = await this.heads([t], staff);
    const names = new Map<string, string>();
    // Only colleagues see who answered.
    if (staff) for (const id of new Set(messages.filter((m) => m.byStaff).map((m) => m.userId))) names.set(id, (await this.users.find(id))!.name);
    return { ...head, messages: messages.map((m) => ({ id: m.id, from: m.byStaff ? 'support' : 'me', ...(names.has(m.userId) && m.byStaff && { officer: names.get(m.userId) }), text: m.text, at: m.createdAt, files: files.filter((f) => f.messageId === m.id).map((f) => ({ id: f.id, name: f.name })) })).map((m) => (staff && m.from === 'me' ? { ...m, from: 'user' } : m)) };
  }
  private notMine(by: string, t: SupportTicket) { if (t.userId === by) throw new ForbiddenException({ code: 'OWN_TICKET', message: 'Someone else must handle your own ticket.' }); }
  private missing() { return new NotFoundException({ code: 'TICKET_NOT_FOUND', message: 'This ticket does not exist.' }); }
}
