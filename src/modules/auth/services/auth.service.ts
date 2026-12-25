import { randomBytes } from 'node:crypto';
import { ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { type Contact, parseContact } from '../../../common/validators/index.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { RateLimitService } from '../../../services/redis/rate-limit.service.js';
import type { Language } from '../../users/enums/language.enum.js';
import { UsersService } from '../../users/services/users.service.js';
import type { RegisterDto } from '../dtos/auth.dto.js';
import { CodePurpose } from '../enums/code-purpose.enum.js';
import { CodesService } from './codes.service.js';
import { SessionsService } from './sessions.service.js';

@Injectable()
export class AuthService {
  /** Compared when the account does not exist, so the answer takes the same time. */
  private readonly nobody = argon2.hash(randomBytes(16));
  constructor(private readonly users: UsersService, private readonly codes: CodesService, private readonly sessions: SessionsService, private readonly limit: RateLimitService, private readonly tx: TransactionService) {}

  async register(dto: RegisterDto) {
    const contact = parseContact(dto.contact)!;
    const passwordHash = await argon2.hash(dto.password);
    await this.tx.run(async () => {
      await this.tx.lock(`contact:${contact.value}`);
      const old = await this.users.findByContact(contact);
      if (old?.verifiedAt) throw this.taken();
      // Nobody proved this contact yet, so the newest registration counts.
      if (old) await this.users.renewUnverified(old.id, { name: dto.name, passwordHash, language: dto.language });
      const id = old?.id ?? (await this.users.create({ name: dto.name, contact, passwordHash, language: dto.language }));
      await this.codes.send({ id, language: dto.language }, CodePurpose.VerifyAccount, contact);
    });
  }

  /** An account made by staff for someone who needs help. The person sets a password later with "forgot password" (SEL-07). */
  async createForSomeone(name: string, contact: Contact, language: Language) {
    return this.users.create({ name, contact, passwordHash: await argon2.hash(randomBytes(32)), language });
  }

  async verify(contactText: string, code: string) {
    const user = await this.users.findByContact(parseContact(contactText)!);
    if (!user || user.suspendedAt) throw CodesService.wrong();
    return this.tx.run(async () => {
      await this.codes.check(user.id, CodePurpose.VerifyAccount, code);
      await this.users.markVerified(user.id);
      return this.sessions.start(user.id);
    });
  }

  /** The answer is the same if the account does not exist, so nobody can test who has an account. */
  async sendAgain(contactText: string, purpose: CodePurpose.VerifyAccount | CodePurpose.ResetPassword) {
    const contact = parseContact(contactText)!;
    const user = await this.users.findByContact(contact);
    if (!user || user.suspendedAt || (purpose === CodePurpose.VerifyAccount && user.verifiedAt)) {
      await this.limit.hit(`code:minute:${contact.value}`, 1, 60);
      return;
    }
    await this.codes.send(user, purpose, contact);
  }

  async login(contactText: string, password: string, ip: string) {
    const contact = parseContact(contactText)!;
    await this.limit.hit(`login:ip:${ip}`, 30, 900);
    await this.limit.hit(`login:contact:${contact.value}`, 10, 900);
    const user = await this.users.findByContact(contact);
    const ok = await argon2.verify((user && (await this.users.passwordHash(user.id))) || (await this.nobody), password);
    if (!user || !ok) throw new UnauthorizedException({ code: 'LOGIN_WRONG', message: 'The email, mobile number or password is wrong.' });
    if (user.suspendedAt) throw new ForbiddenException({ code: 'ACCOUNT_SUSPENDED', message: 'This account is suspended. Please contact support.' });
    if (!user.verifiedAt) throw new ForbiddenException({ code: 'ACCOUNT_NOT_VERIFIED', message: 'Enter the code we sent you first.' });
    return this.sessions.start(user.id);
  }

  async resetPassword(contactText: string, code: string, password: string) {
    const user = await this.users.findByContact(parseContact(contactText)!);
    if (!user || user.suspendedAt) throw CodesService.wrong();
    const passwordHash = await argon2.hash(password);
    await this.tx.run(async () => {
      await this.codes.check(user.id, CodePurpose.ResetPassword, code);
      await this.users.setPassword(user.id, passwordHash);
      if (!user.verifiedAt) await this.users.markVerified(user.id);
      await this.sessions.endAll(user.id);
    });
  }

  async changePassword(userId: string, sessionId: string, current: string, password: string) {
    await this.limit.hit(`password:${userId}`, 10, 900);
    if (!(await argon2.verify((await this.users.passwordHash(userId))!, current))) throw new ForbiddenException({ code: 'PASSWORD_WRONG', message: 'Your current password is wrong.' });
    const passwordHash = await argon2.hash(password);
    await this.tx.run(async () => {
      await this.users.setPassword(userId, passwordHash);
      await this.sessions.endAll(userId, sessionId);
    });
  }

  /** The new email or number is saved only after its own code is entered. */
  async askContactChange(userId: string, contactText: string) {
    const contact = parseContact(contactText)!;
    if (await this.users.findByContact(contact)) throw this.taken();
    await this.codes.send((await this.users.find(userId))!, CodePurpose.ChangeContact, contact);
  }
  confirmContactChange(userId: string, code: string) {
    return this.tx.run(async () => {
      const contact = await this.codes.check(userId, CodePurpose.ChangeContact, code);
      if (await this.users.findByContact(contact)) throw this.taken();
      await this.users.setContact(userId, contact);
      return this.users.profile(userId);
    });
  }
  private taken() { return new ConflictException({ code: 'CONTACT_USED', message: 'This email or mobile number already has an account. Please log in.' }); }
}
