import { Injectable } from '@nestjs/common';
import { type PageDto, paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { StaffRole } from '../../roles/enums/staff-role.enum.js';
import { RolesService } from '../../roles/services/roles.service.js';
import { UsersService } from '../../users/services/users.service.js';
import type { NotificationEvent } from '../enums/notification-event.enum.js';
import { NotificationsRepository } from '../repository/notifications.repository.js';
import { MessageQueueService } from './message-queue.service.js';
import { messageText } from './message-texts.js';

@Injectable()
export class NotificationsService {
  constructor(private readonly notifications: NotificationsRepository, private readonly users: UsersService, private readonly roles: RolesService, private readonly queue: MessageQueueService, private readonly tx: TransactionService) {}

  /**
   * In the app, and by email if the person has one (NOT-01). Saved together with the change that caused it.
   * If the queue is off, the change still succeeds and the worker finds the message later (NOT-05).
   * SMS costs money, so it is only for the two events of NOT-01.
   */
  async notify(userId: string, event: NotificationEvent, data: Record<string, string>, sms = false) {
    const user = await this.users.find(userId);
    if (!user) return;
    await this.notifications.add({ userId, channel: 'app', event, data, sentAt: new Date() });
    for (const channel of ['email', 'sms'] as const) {
      if (channel === 'email' ? !user.email : !sms || !user.phone) continue;
      const id = await this.notifications.add({ userId, channel, event, data });
      await this.tx.afterCommit(() => this.queue.notification(id));
    }
  }
  async notifyStaff(role: `${StaffRole}`, event: NotificationEvent, data: Record<string, string>) { for (const id of await this.roles.with(role as StaffRole)) await this.notify(id, event, data); }
  async inbox(userId: string, p: PageDto) {
    const [[rows, total], unread, user] = await Promise.all([this.notifications.inbox(userId, (p.page - 1) * p.size, p.size), this.notifications.unread(userId), this.users.find(userId)]);
    return { ...paged(rows.map((n) => ({ id: n.id, event: n.event, ...messageText(n.event, user!.language, n.data), createdAt: n.createdAt, read: !!n.readAt })), total, p), unread };
  }
  async markRead(userId: string) { await this.notifications.read(userId); }
}
