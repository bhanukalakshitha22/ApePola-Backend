import { Injectable } from '@nestjs/common';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { CommissionRate } from '../models/commission-rate.model.js';

@Injectable()
export class CommissionsRepository extends BaseRepository<CommissionRate> {
  constructor(tx: TransactionService) { super(tx, CommissionRate); }
  /** The normal rate, and the special ones that still count. */
  list() { return this.repo.createQueryBuilder('r').where('r.endsAt IS NULL OR r.endsAt > now()').orderBy('r.startsAt', 'DESC').getMany(); }
  /** Starts now, by the clock of the database. Old rates stay in the table, so it is always clear which rate was used when. */
  async add(r: Partial<CommissionRate>) { return (await this.repo.insert(r)).identifiers[0].id as string; }
  /** Only for special rates. The normal rate has no end: the newest one wins, so there is always one. */
  endSpecial(storeId: string) { return this.query(`UPDATE commission_rates SET ends_at = greatest(now(), starts_at + interval '1 millisecond') WHERE store_id = $1 AND (ends_at IS NULL OR ends_at > now())`, [storeId]); }
  /** The seller's special rate first, then the normal one. The newest wins. The 5 seconds are for a database clock that is corrected backwards. */
  current(storeId: string) {
    return this.repo.createQueryBuilder('r').where(`(r.storeId = :storeId OR r.storeId IS NULL) AND r.startsAt <= now() + interval '5 seconds' AND (r.endsAt IS NULL OR r.endsAt > now())`, { storeId })
      .orderBy('r.storeId', 'ASC', 'NULLS LAST').addOrderBy('r.startsAt', 'DESC').getOneOrFail();
  }
}
