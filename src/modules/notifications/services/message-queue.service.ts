import { type JobsOptions, Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Contact } from '../../../common/validators/index.js';

export const MESSAGES = 'messages';
export type CodeJob = { contact: Contact; code: string; language: 'en' | 'si' | 'ta' };
export type NotificationJob = { id: string };

/** Puts messages in the queue. The worker container sends them. */
@Injectable()
export class MessageQueueService {
  constructor(@InjectQueue(MESSAGES) private readonly queue: Queue) {}
  /** The code itself is only in this short-lived job, never in the database. */
  async code(job: CodeJob) {
    await this.add('code', job, { attempts: 3, backoff: { type: 'fixed', delay: 5000 }, priority: 1, removeOnComplete: true, removeOnFail: true });
  }
  /** The same message is never waiting twice, because its ID is the job ID. */
  async notification(id: string) {
    await this.add('notification', { id } satisfies NotificationJob, { jobId: id, attempts: 6, backoff: { type: 'exponential', delay: 30_000 }, priority: 5, removeOnComplete: true, removeOnFail: true });
  }
  /** If Redis is off, stop waiting after 3 seconds. The worker finds saved messages later. */
  private async add(name: string, data: object, options: JobsOptions) {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('The queue does not answer')), 3000); });
    await Promise.race([this.queue.add(name, data, options), late]).finally(() => clearTimeout(timer));
  }
}
