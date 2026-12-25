import type { EntityTarget, ObjectLiteral, Repository } from 'typeorm';
import type { TransactionService } from './transaction.service.js';

export abstract class BaseRepository<T extends ObjectLiteral> {
  protected constructor(protected readonly tx: TransactionService, private readonly entity: EntityTarget<T>) {}
  protected get repo(): Repository<T> {
    return this.tx.manager.getRepository(this.entity);
  }
  protected query<R>(sql: string, params: unknown[] = []): Promise<R[]> {
    return this.tx.manager.query(sql, params);
  }
}
