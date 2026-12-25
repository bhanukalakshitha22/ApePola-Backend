import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { Redis } from 'ioredis';
import { env } from '../../config/env.js';

@Injectable()
export class RedisService implements OnApplicationShutdown {
  readonly client = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2 });
  private readonly more: Redis[] = [];
  constructor() {
    this.client.on('error', (e) => new Logger('Redis').error(e.message));
  }
  /** Two more connections, for live messages between the API containers. */
  pubSub() {
    const log = new Logger('Redis');
    // The subscriber waits for Redis as long as needed. A live message that cannot be sent is only logged: the message itself is already saved.
    const [publisher, subscriber] = [this.client.duplicate(), this.client.duplicate({ maxRetriesPerRequest: null })];
    const publish = publisher.publish.bind(publisher) as (channel: string | Buffer, message: string | Buffer) => Promise<number>;
    publisher.publish = ((channel: string | Buffer, message: string | Buffer) => publish(channel, message).catch((e: Error) => { log.error(`Live message not sent: ${e.message}`); return 0; })) as typeof publisher.publish;
    for (const c of [publisher, subscriber]) { c.on('error', (e) => log.error(e.message)); this.more.push(c); }
    return { publisher, subscriber };
  }
  onApplicationShutdown() {
    for (const c of this.more) c.disconnect();
    this.client.disconnect();
  }
}
