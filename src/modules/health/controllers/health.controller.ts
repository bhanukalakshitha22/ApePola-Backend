import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Public } from '../../../common/decorators/index.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { RedisService } from '../../../services/redis/redis.service.js';

@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly tx: TransactionService, private readonly redis: RedisService) {}
  @Get()
  async check() {
    const [database, redis] = await Promise.all([this.tx.manager.query('SELECT 1').then(() => 'ok', () => 'down'), this.redis.client.ping().then(() => 'ok', () => 'down')]);
    if (database !== 'ok' || redis !== 'ok') throw new ServiceUnavailableException({ code: 'NOT_READY', message: 'Not ready', database, redis });
    return { database, redis };
  }
}
