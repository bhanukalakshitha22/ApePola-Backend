import { Injectable } from '@nestjs/common';
import { IsNull } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { Notification } from '../models/notification.model.js';

@Injectable()
export class NotificationsRepository extends BaseRepository<Notification> {
  constructor(tx: TransactionService) { super(tx, Notification); }
  async add(n: Partial<Notification>) { const { raw } = await this.repo.createQueryBuilder().insert().values(n as never).returning('id').execute(); return raw[0].id as string; }
  byId(id: string) { return this.repo.findOneBy({ id }); }
  mark(id: string, change: Partial<Notification>) { return this.repo.update({ id }, change as never); }
  inbox(userId: string, skip: number, take: number) { return this.repo.findAndCount({ where: { userId, channel: 'app' }, order: { createdAt: 'DESC' }, skip, take }); }
  unread(userId: string) { return this.repo.countBy({ userId, channel: 'app', readAt: IsNull() }); }
  read(userId: string) { return this.repo.update({ userId, channel: 'app', readAt: IsNull() }, { readAt: new Date() }); }
  /** Messages that should have been sent by now, for example because Redis was off. */
  waiting() { return this.query<{ id: string }>(`SELECT id FROM notifications WHERE channel <> 'app' AND sent_at IS NULL AND failed_at IS NULL AND created_at < now() - interval '2 minutes' ORDER BY created_at LIMIT 500`); }
}
