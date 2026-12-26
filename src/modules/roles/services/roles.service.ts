import { ForbiddenException, Injectable } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import type { StaffRole } from '../enums/staff-role.enum.js';
import { RolesRepository } from '../repository/roles.repository.js';

@Injectable()
export class RolesService {
  constructor(private readonly roles: RolesRepository, private readonly audit: AuditLogsService, private readonly tx: TransactionService) {}
  of(userId: string) { return this.roles.of(userId); }
  ofMany(userIds: string[]) { return this.roles.ofMany(userIds); }
  /** Everyone with this role. */
  with(role: StaffRole) { return this.roles.with(role); }

  /** `by` is null only for the "grant-role" command, which makes the first administrator. */
  change(by: string | null, userId: string, role: StaffRole, give: boolean) {
    // Nobody can give themselves more power, and the last administrator cannot be removed by mistake.
    if (by === userId) throw new ForbiddenException({ code: 'OWN_ROLE', message: 'Another administrator must change your roles.' });
    return this.tx.run(async () => {
      await (give ? this.roles.add(userId, role) : this.roles.remove(userId, role));
      await this.audit.record(by, give ? `role.give.${role}` : `role.remove.${role}`, 'user', userId);
      return { roles: await this.roles.of(userId) };
    });
  }
}
