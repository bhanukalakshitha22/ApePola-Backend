import { HttpException, Injectable } from '@nestjs/common';
import { RedisService } from './redis.service.js';

/** Limits how often something can be tried (QLT-03). Shared by all API containers. */
@Injectable()
export class RateLimitService {
  constructor(private readonly redis: RedisService) {}

  async hit(key: string, limit: number, seconds: number) {
    const script = `local n = redis.call('INCR', KEYS[1]) if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end return {n, redis.call('TTL', KEYS[1])}`;
    const [count, ttl] = (await this.redis.client.eval(script, 1, `limit:${key}`, seconds)) as [number, number];
    if (count > limit) throw new HttpException({ code: 'TOO_MANY_TRIES', message: 'Too many tries. Please wait and try again.', retryAfter: Math.max(ttl, 1) }, 429);
  }
}
