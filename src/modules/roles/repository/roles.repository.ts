import { Injectable } from '@nestjs/common';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { StaffRole } from '../enums/staff-role.enum.js';
import { UserRole } from '../models/user-role.model.js';

@Injectable()
export class RolesRepository extends BaseRepository<UserRole> {
  constructor(tx: TransactionService) { super(tx, UserRole); }
  async of(userId: string) { return (await this.repo.findBy({ userId })).map((r) => r.role); }
  async with(role: StaffRole) { return (await this.repo.findBy({ role })).map((r) => r.userId); }
  add(userId: string, role: StaffRole) { return this.repo.createQueryBuilder().insert().values({ userId, role }).orIgnore().execute(); }
  remove(userId: string, role: StaffRole) { return this.repo.delete({ userId, role }); }
}
