import { Injectable } from '@nestjs/common';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AuditLog } from '../models/audit-log.model.js';

@Injectable()
export class AuditLogsRepository extends BaseRepository<AuditLog> {
  constructor(tx: TransactionService) { super(tx, AuditLog); }
  add(entry: Partial<AuditLog>) { return this.repo.insert(entry); }
  list(filter: { entityType?: string; entityId?: string }, skip: number, take: number) {
    return this.repo.findAndCount({ where: filter, order: { createdAt: 'DESC' }, skip, take });
  }
}
