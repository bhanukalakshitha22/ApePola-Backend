import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { BadRequestException, Injectable } from '@nestjs/common';
import { type Contact, parseContact } from '../../../common/validators/index.js';
import { env } from '../../../config/env.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { RateLimitService } from '../../../services/redis/rate-limit.service.js';
import { MessageQueueService } from '../../notifications/services/message-queue.service.js';
import type { CodePurpose } from '../enums/code-purpose.enum.js';
import { CodesRepository } from '../repository/codes.repository.js';

const MINUTES = 10;
const ATTEMPTS = 5;
type Person = { id: string; language: 'en' | 'si' | 'ta'; email?: string | null; phone?: string | null };

/** 6-digit codes: 10 minutes, 5 tries (AUTH-02). Other modules use this for their own confirmations. */
@Injectable()
export class CodesService {
  constructor(private readonly codes: CodesRepository, private readonly queue: MessageQueueService, private readonly limit: RateLimitService, private readonly tx: TransactionService) {}

  async send(user: Person, purpose: CodePurpose, to?: Contact) {
    const contact = to ?? parseContact(user.phone ?? user.email);
    if (!contact) throw new BadRequestException({ code: 'NO_CONTACT', message: 'Add an email or mobile number first.' });
    // Each SMS costs money, so one a minute and five an hour for each number.
    await this.limit.hit(`code:minute:${contact.value}`, 1, 60);
    await this.limit.hit(`code:hour:${contact.value}`, 5, 3600);
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.codes.replace({ userId: user.id, purpose, target: contact.value, codeHash: this.hash(user.id, purpose, code), expiresAt: new Date(Date.now() + MINUTES * 60_000) });
    await this.tx.afterCommit(() => this.queue.code({ contact, code, language: user.language }));
  }

  /** Returns the contact the code was sent to. A code works once. */
  async check(userId: string, purpose: CodePurpose, code: string): Promise<Contact> {
    const row = await this.codes.takeAttempt(userId, purpose, ATTEMPTS);
    if (!row || !timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(this.hash(userId, purpose, code))) || !(await this.codes.use(row.id))) throw CodesService.wrong();
    return parseContact(row.target)!;
  }
  static wrong() { return new BadRequestException({ code: 'CODE_WRONG', message: 'This code is wrong or too old. Ask for a new one.' }); }

  private hash(...parts: string[]) { return createHmac('sha256', env.CODE_SECRET).update(parts.join('|')).digest('hex'); }
}
