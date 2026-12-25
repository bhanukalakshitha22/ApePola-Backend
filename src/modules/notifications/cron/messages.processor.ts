import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { MailService } from '../../../services/mail/mail.service.js';
import { SmsService } from '../../../services/sms/sms.service.js';
import { UsersService } from '../../users/services/users.service.js';
import { NotificationsRepository } from '../repository/notifications.repository.js';
import { type CodeJob, MESSAGES, type NotificationJob } from '../services/message-queue.service.js';
import { codeSubject, codeText, messageText } from '../services/message-texts.js';

/** Sends emails and SMS. A failed one is tried again later (NOT-05). Runs only in the worker container. */
@Processor(MESSAGES, { concurrency: 3 })
export class MessagesProcessor extends WorkerHost {
  private readonly log = new Logger(MessagesProcessor.name);
  constructor(private readonly notifications: NotificationsRepository, private readonly users: UsersService, private readonly mail: MailService, private readonly sms: SmsService) { super(); }

  async process(job: Job<CodeJob | NotificationJob>) {
    if (job.name === 'code') return this.sendCode(job.data as CodeJob);
    const { id } = job.data as NotificationJob;
    try {
      await this.sendNotification(id);
    } catch (e) {
      this.log.warn(`Message ${id}, try ${job.attemptsMade + 1}: ${(e as Error).message}`);
      if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) await this.notifications.mark(id, { failedAt: new Date() });
      throw e;
    }
  }
  private async sendCode({ contact, code, language }: CodeJob) {
    const text = codeText(language, code);
    await (contact.channel === 'sms' ? this.sms.send(contact.value, text) : this.mail.send(contact.value, codeSubject(language), text));
  }
  private async sendNotification(id: string) {
    const n = await this.notifications.byId(id);
    // The job can run twice, so check the database first.
    if (!n || n.sentAt || n.failedAt) return;
    const user = await this.users.find(n.userId);
    const { title, body } = messageText(n.event, user!.language, n.data);
    if (n.channel === 'email' && user?.email) await this.mail.send(user.email, title, body);
    if (n.channel === 'sms' && user?.phone) await this.sms.send(user.phone, `ApePola: ${title}. ${body}`);
    await this.notifications.mark(id, { sentAt: new Date() });
  }
}
