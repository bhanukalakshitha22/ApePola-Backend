import { Queue } from 'bullmq';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { NotificationsRepository } from '../repository/notifications.repository.js';
import { MessageQueueService } from '../services/message-queue.service.js';

export const RESEND = 'resend-waiting';

/** Every minute: finds messages that never reached the queue. PostgreSQL keeps the truth, not Redis. */
@Processor(RESEND)
export class ResendWaitingCron extends WorkerHost implements OnApplicationBootstrap {
  private readonly log = new Logger(ResendWaitingCron.name);
  constructor(@InjectQueue(RESEND) private readonly timer: Queue, private readonly notifications: NotificationsRepository, private readonly queue: MessageQueueService) { super(); }
  /** With several workers this still runs once a minute, because the timer is in Redis. */
  async onApplicationBootstrap() { await this.timer.upsertJobScheduler('every-minute', { every: 60_000 }, { opts: { removeOnComplete: true, removeOnFail: 100 } }); }
  async process() {
    const rows = await this.notifications.waiting();
    for (const { id } of rows) await this.queue.notification(id);
    if (rows.length) this.log.log(`${rows.length} waiting messages checked`);
  }
}
