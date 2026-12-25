import { Injectable } from '@nestjs/common';
import type { Contact } from '../../../common/validators/index.js';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { UserFilterDto } from '../dtos/users.dto.js';
import { User } from '../models/user.model.js';
import { userSearch } from '../pipelines/user-search.pipeline.js';

@Injectable()
export class UsersRepository extends BaseRepository<User> {
  constructor(tx: TransactionService) { super(tx, User); }
  byId(id: string) { return this.repo.findOneBy({ id }); }
  byContact(c: Contact) { return this.repo.findOneBy(c.channel === 'email' ? { email: c.value } : { phone: c.value }); }
  async passwordHash(id: string) { return (await this.repo.findOne({ where: { id }, select: { id: true, passwordHash: true } }))?.passwordHash ?? null; }
  async create(user: Partial<User>) { const { raw } = await this.repo.createQueryBuilder().insert().values(user).returning('id').execute(); return raw[0].id as string; }
  update(id: string, change: Partial<User>) { return this.repo.update({ id }, change); }
  search(f: UserFilterDto) { return userSearch(this.repo, f); }
}
