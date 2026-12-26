import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { paged } from '../../../common/dtos/page.dto.js';
import type { Contact } from '../../../common/validators/index.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import { RolesService } from '../../roles/services/roles.service.js';
import type { UpdateProfileDto, UserFilterDto } from '../dtos/users.dto.js';
import type { Language } from '../enums/language.enum.js';
import { UsersRepository } from '../repository/users.repository.js';

@Injectable()
export class UsersService {
  private readonly followers: ((userId: string) => Promise<void>)[] = [];
  constructor(private readonly users: UsersRepository, private readonly roles: RolesService, private readonly audit: AuditLogsService, private readonly tx: TransactionService) {}

  find(id: string) { return this.users.byId(id); }
  findByContact(c: Contact) { return this.users.byContact(c); }
  passwordHash(id: string) { return this.users.passwordHash(id); }

  create(u: { name: string; contact: Contact; passwordHash: string; language: Language }) {
    return this.users.create({ name: u.name, passwordHash: u.passwordHash, language: u.language, email: u.contact.channel === 'email' ? u.contact.value : null, phone: u.contact.channel === 'sms' ? u.contact.value : null });
  }
  async renewUnverified(id: string, change: { name: string; passwordHash: string; language: Language }) { await this.users.update(id, change); }
  async markVerified(id: string) { await this.users.update(id, { verifiedAt: new Date() }); }
  async setPassword(id: string, passwordHash: string) { await this.users.update(id, { passwordHash }); }
  async setContact(id: string, c: Contact) { await this.users.update(id, c.channel === 'email' ? { email: c.value } : { phone: c.value }); }

  async profile(id: string) {
    // One after the other, because this also runs inside a transaction.
    const u = await this.users.byId(id);
    if (!u) throw new NotFoundException();
    const roles = await this.roles.of(id);
    return { id: u.id, name: u.name, email: u.email, phone: u.phone, language: u.language, verified: !!u.verifiedAt, roles };
  }
  async updateProfile(id: string, dto: UpdateProfileDto) {
    const change = { ...(dto.name && { name: dto.name }), ...(dto.language && { language: dto.language }) };
    if (Object.keys(change).length) await this.users.update(id, change);
    return this.profile(id);
  }

  async search(f: UserFilterDto) {
    const [items, total] = await this.users.search(f);
    const roles = await this.roles.ofMany(items.map((u) => u.id));
    return paged(items.map((u) => ({ ...u, roles: roles.filter((r) => r.userId === u.id).map((r) => r.role) })), total, f);
  }

  /** For modules that must follow a suspension. It runs in the same transaction, so both happen or neither. This module may not know the others. */
  onSuspension(follow: (userId: string) => Promise<void>) { this.followers.push(follow); }

  /** A suspended user is logged out at once, because every request checks this (AUTH-07). */
  setSuspended(by: string, id: string, suspend: boolean, reason: string) {
    if (by === id) throw new ForbiddenException({ code: 'OWN_ACCOUNT', message: 'You cannot suspend your own account.' });
    return this.tx.run(async () => {
      if (!(await this.users.byId(id))) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'This user does not exist.' });
      await this.users.update(id, { suspendedAt: suspend ? new Date() : null });
      for (const follow of this.followers) await follow(id);
      await this.audit.record(by, suspend ? 'user.suspend' : 'user.reactivate', 'user', id, reason);
      return this.users.byId(id);
    });
  }
}
