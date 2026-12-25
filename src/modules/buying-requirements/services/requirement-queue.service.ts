import { Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';

export const REQUIREMENTS = 'requirements';

/** Asks the worker to look for suppliers at once. If Redis is off, the worker finds the new requirement within a minute. */
@Injectable()
export class RequirementQueueService {
  constructor(@InjectQueue(REQUIREMENTS) private readonly queue: Queue) {}
  async look() {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('The queue does not answer')), 3000); });
    await Promise.race([this.queue.add('new', {}, { removeOnComplete: true, removeOnFail: true }), late]).finally(() => clearTimeout(timer));
  }
}
