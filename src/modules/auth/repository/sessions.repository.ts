import { Injectable } from '@nestjs/common';
import { MoreThan, Not } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { Session } from '../models/session.model.js';

@Injectable()
export class SessionsRepository extends BaseRepository<Session> {
  constructor(tx: TransactionService) { super(tx, Session); }
  async create(s: Partial<Session>) { const { raw } = await this.repo.createQueryBuilder().insert().values(s).returning('id').execute(); return raw[0].id as string; }
  active(id: string) { return this.repo.findOneBy({ id, expiresAt: MoreThan(new Date()) }); }
  byToken(tokenHash: string) { return this.repo.findOneBy({ tokenHash, expiresAt: MoreThan(new Date()) }); }
  byPreviousToken(previousHash: string) { return this.repo.findOneBy({ previousHash }); }
  async rotate(id: string, oldHash: string, tokenHash: string, expiresAt: Date) {
    return ((await this.repo.update({ id, tokenHash: oldHash }, { tokenHash, previousHash: oldHash, rotatedAt: new Date(), expiresAt })).affected ?? 0) > 0;
  }
  remove(id: string) { return this.repo.delete({ id }); }
  removeAll(userId: string, except?: string) { return this.repo.delete({ userId, ...(except && { id: Not(except) }) }); }
  deleteOld() { return this.query(`DELETE FROM sessions WHERE expires_at < now()`); }
}
