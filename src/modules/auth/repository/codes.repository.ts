import { Injectable } from '@nestjs/common';
import { IsNull } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { CodePurpose } from '../enums/code-purpose.enum.js';
import { VerificationCode } from '../models/verification-code.model.js';

@Injectable()
export class CodesRepository extends BaseRepository<VerificationCode> {
  constructor(tx: TransactionService) { super(tx, VerificationCode); }
  /** A new code cancels the older one. */
  async replace(c: Partial<VerificationCode>) {
    await this.repo.update({ userId: c.userId, purpose: c.purpose, usedAt: IsNull() }, { usedAt: new Date() });
    await this.repo.insert(c);
  }
  /** Counts the try first, in one step and outside the request's transaction, so parallel guesses cannot pass the limit. */
  async takeAttempt(userId: string, purpose: CodePurpose, max: number) {
    const [row] = await this.tx.outside<{ id: string; target: string; code_hash: string }>(
      `WITH latest AS (SELECT id FROM verification_codes WHERE user_id = $1 AND purpose = $2 ORDER BY created_at DESC LIMIT 1),
       hit AS (UPDATE verification_codes c SET attempts = attempts + 1 FROM latest WHERE c.id = latest.id AND c.used_at IS NULL AND c.expires_at > now() AND c.attempts < $3 RETURNING c.id, c.target, c.code_hash)
       SELECT * FROM hit`, [userId, purpose, max]);
    return row ?? null;
  }
  async use(id: string) { return ((await this.repo.update({ id, usedAt: IsNull() }, { usedAt: new Date() })).affected ?? 0) > 0; }
  deleteOld() { return this.query(`DELETE FROM verification_codes WHERE expires_at < now() - interval '1 day'`); }
}
