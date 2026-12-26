import { Injectable } from '@nestjs/common';
import { paged } from '../../../common/dtos/page.dto.js';
import type { AuditFilterDto } from '../dtos/audit-filter.dto.js';
import { AuditLogsRepository } from '../repository/audit-logs.repository.js';

@Injectable()
export class AuditLogsService {
  constructor(private readonly logs: AuditLogsRepository) {}
  /** Call inside the same transaction as the change, so there is never a change without a record. */
  async record(userId: string | null, action: string, entityType: string, entityId: string, reason?: string) {
    await this.logs.add({ userId, action, entityType, entityId, reason: reason ?? null });
  }
  async list(f: AuditFilterDto) {
    const [items, total] = await this.logs.list(f);
    const names = new Map((await this.logs.names(items.map((a) => a.id))).map((n) => [n.id, n]));
    return paged(items.map((a) => ({ ...a, byName: names.get(a.id)!.byName, about: names.get(a.id)!.about })), total, f);
  }
}
