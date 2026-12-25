import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable, Logger } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

type Store = { manager: EntityManager; afterCommit: (() => Promise<unknown>)[] };

/**
 * One database transaction across modules (QLT-07). Every repository inside `run` uses it by itself,
 * so a change in several modules is saved completely or not at all.
 */
@Injectable()
export class TransactionService {
  private readonly log = new Logger(TransactionService.name);
  private readonly current = new AsyncLocalStorage<Store>();
  constructor(private readonly db: DataSource) {}

  get manager(): EntityManager {
    return this.current.getStore()?.manager ?? this.db.manager;
  }

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.current.getStore()) return work();
    const store: Store = { manager: this.db.manager, afterCommit: [] };
    const result = await this.db.transaction((manager) => this.current.run({ ...store, manager }, work));
    for (const f of store.afterCommit) await f().catch((e) => this.log.error('A step after saving failed', e));
    return result;
  }

  /** Runs after the data is really saved, for example to add a job to the queue. */
  async afterCommit(f: () => Promise<unknown>) {
    const store = this.current.getStore();
    if (store) store.afterCommit.push(f);
    else await f();
  }

  /** Waits for other changes to the same thing. Released when the transaction ends. */
  async lock(key: string) {
    await this.manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);
  }

  /** Runs outside the transaction, so it stays saved even if the request fails. */
  outside<T>(sql: string, params: unknown[]): Promise<T[]> {
    return this.db.query(sql, params);
  }
}
