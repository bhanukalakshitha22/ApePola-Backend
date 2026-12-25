import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import { AccessService } from '../../b2b/services/access.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import type { MessagePageDto, ReportDto, ReportFilterDto } from '../dtos/chat.dto.js';
import { ReportStatus as S } from '../enums/chat.enums.js';
import type { BusinessReport } from '../models/chat.models.js';
import { ReportsRepository } from '../repository/reports.repository.js';
import { ChatService } from './chat.service.js';

/** Reports about a business. Staff can read a conversation only while they handle its report (B2B-08, B2B-09). */
@Injectable()
export class ReportsService {
  constructor(private readonly reports: ReportsRepository, private readonly chat: ChatService, private readonly access: AccessService, private readonly notifications: NotificationsService, private readonly audit: AuditLogsService, private readonly tx: TransactionService) {}

  async report(userId: string, about: string, d: ReportDto) {
    const me = await this.access.mine(userId);
    const card = (await this.access.cards([about])).get(about);
    if (!card || me === about) throw this.access.missing();
    if (d.conversationId && (await this.chat.seat(userId, d.conversationId)).other !== about) throw this.access.missing();
    await this.tx.run(async () => {
      await this.tx.lock(`report:${me}:${about}`);
      if (await this.reports.hasOpen(me, about)) throw new ConflictException({ code: 'ALREADY_REPORTED', message: 'We are already looking at your report.' });
      await this.reports.add({ reporterId: me, reportedId: about, conversationId: d.conversationId ?? null, reason: d.reason, status: S.Open });
      await this.notifications.notifyStaff('support', E.BusinessReported, { name: card.name });
    });
  }

  // ---- staff ----
  async list(f: ReportFilterDto) {
    const [rows, total] = await this.reports.list(f);
    const cards = await this.access.cards(rows.flatMap((r) => [r.reporterId, r.reportedId]));
    return paged(rows.map((r) => ({ ...r, reporter: cards.get(r.reporterId), reported: cards.get(r.reportedId) })), total, f);
  }
  start(by: string, id: string) {
    return this.step(by, id, 'start', async (r) => {
      if (r.status !== S.Open) throw this.wrong(r);
      for (const b of [r.reporterId, r.reportedId]) if ((await this.access.ownerOf(b)) === by) throw new ForbiddenException({ code: 'OWN_REPORT', message: 'Someone else must handle a report about your own business.' });
      await this.reports.update(id, { status: S.Handling, handledBy: by });
    });
  }
  close(by: string, id: string, outcome: string) {
    return this.step(by, id, 'close', async (r) => {
      if (r.status !== S.Handling || r.handledBy !== by) throw this.wrong(r);
      await this.reports.update(id, { status: S.Closed, outcome, closedAt: new Date() });
    }, outcome);
  }
  /** Every look is written down. */
  async messages(by: string, id: string, p: MessagePageDto) {
    const conversationId = await this.mayRead(by, id);
    await this.audit.record(by, 'conversation.read', 'conversation', conversationId, `Report ${id}`);
    return this.chat.forReport(conversationId, p);
  }
  async file(by: string, id: string, fileId: string) {
    const conversationId = await this.mayRead(by, id);
    const link = await this.chat.fileLink(conversationId, fileId);
    await this.audit.record(by, 'conversation.file', 'conversation', conversationId, link.name);
    return link;
  }

  private async mayRead(by: string, id: string) {
    const r = await this.reports.one(id);
    if (!r?.conversationId) throw new NotFoundException({ code: 'NO_CONVERSATION', message: 'This report has no conversation.' });
    if (r.status !== S.Handling || r.handledBy !== by) throw new ForbiddenException({ code: 'NOT_HANDLING', message: 'Start handling this report first.' });
    return r.conversationId;
  }
  private step(by: string, id: string, action: string, work: (r: BusinessReport) => Promise<void>, note?: string) {
    return this.tx.run(async () => {
      const r = await this.reports.locked(id);
      if (!r) throw new NotFoundException({ code: 'REPORT_NOT_FOUND', message: 'This report does not exist.' });
      await work(r);
      await this.audit.record(by, `business_report.${action}`, 'business_report', id, note);
      return this.reports.one(id);
    });
  }
  private wrong(r: BusinessReport) { return new ConflictException({ code: 'STATUS', message: 'This is not possible with the current status.', status: r.status }); }
}
