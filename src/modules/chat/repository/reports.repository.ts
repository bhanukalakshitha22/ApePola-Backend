import { Injectable } from '@nestjs/common';
import { In, Not } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { ReportFilterDto } from '../dtos/chat.dto.js';
import { ReportStatus } from '../enums/chat.enums.js';
import { BusinessReport } from '../models/chat.models.js';

@Injectable()
export class ReportsRepository extends BaseRepository<BusinessReport> {
  constructor(tx: TransactionService) { super(tx, BusinessReport); }
  add(r: Partial<BusinessReport>) { return this.repo.save(r); }
  one(id: string) { return this.repo.findOneBy({ id }); }
  locked(id: string) { return this.repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }); }
  update(id: string, change: Partial<BusinessReport>) { return this.repo.update({ id }, change); }
  hasOpen(reporterId: string, reportedId: string) { return this.repo.existsBy({ reporterId, reportedId, status: Not(ReportStatus.Closed) }); }
  list(f: ReportFilterDto) { return this.repo.findAndCount({ where: { status: f.status ?? In([ReportStatus.Open, ReportStatus.Handling]) }, order: { createdAt: 'ASC', id: 'ASC' }, skip: (f.page - 1) * f.size, take: f.size }); }
}
