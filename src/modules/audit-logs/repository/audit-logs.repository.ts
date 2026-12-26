import { Injectable } from '@nestjs/common';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { AuditFilterDto } from '../dtos/audit-filter.dto.js';
import { AuditLog } from '../models/audit-log.model.js';
import { AUDIT_NAMES, auditList } from '../pipelines/audit-list.pipeline.js';

@Injectable()
export class AuditLogsRepository extends BaseRepository<AuditLog> {
  constructor(tx: TransactionService) { super(tx, AuditLog); }
  add(entry: Partial<AuditLog>) { return this.repo.insert(entry); }
  list(f: AuditFilterDto) { return auditList(this.repo, f); }
  names(ids: string[]) { return this.query<{ id: string; byName: string | null; about: string | null }>(AUDIT_NAMES, [ids]); }
}
