import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { ApplicationsService } from '../../sellers/services/applications.service.js';
import { StoresService } from '../../stores/services/stores.service.js';
import { UsersService } from '../../users/services/users.service.js';
import type { PayoutFilterDto, StatementDto } from '../dtos/settlements.dto.js';
import type { Payout } from '../models/settlements.models.js';
import { LedgerRepository } from '../repository/ledger.repository.js';
import { PayoutsRepository } from '../repository/payouts.repository.js';
import { payBy } from '../validators/settlement-rules.js';
import { LedgerService } from './ledger.service.js';

/** Money to the sellers (SET-05, SET-06). */
@Injectable()
export class PayoutsService {
  constructor(
    private readonly payouts: PayoutsRepository, private readonly entries: LedgerRepository, private readonly ledger: LedgerService, private readonly sellers: ApplicationsService, private readonly stores: StoresService, private readonly users: UsersService,
    private readonly notifications: NotificationsService, private readonly audit: AuditLogsService, private readonly tx: TransactionService,
  ) {}

  // ---- the seller ----
  async balance(userId: string) {
    const { storeId } = await this.shop(userId);
    return { ...(await this.ledger.balance(storeId)), ...(await this.payouts.sums(storeId)) };
  }
  async statement(userId: string, f: StatementDto) { return this.ledger.statement((await this.shop(userId)).storeId, f); }
  async mine(userId: string, f: PayoutFilterDto) {
    const [rows, total] = await this.payouts.list(f, (await this.shop(userId)).storeId);
    const items = [];
    for (const p of rows) { const a = await this.sellers.bankAccount(p.bankAccountId); items.push({ id: p.id, number: p.number, amount: p.amount, status: p.status, reason: p.reason, bankReference: p.bankReference, requestedAt: p.requestedAt, payBy: p.payBy, paidAt: p.paidAt, account: { bank: a.bank, last4: a.accountNumber.slice(-4) } }); }
    return paged(items, total, f);
  }
  async request(userId: string, amount: number) {
    const { businessId, storeId } = await this.shop(userId);
    await this.tx.run(async () => {
      // One request after the other, and the money leaves the balance at once. So two requests never use the same money (SET-06).
      await this.tx.lock(`payout:${storeId}`);
      const account = await this.sellers.activeBankAccount(businessId);
      if (!account) throw new ConflictException({ code: 'NO_BANK_ACCOUNT', message: 'Your bank account is not approved yet.' });
      const { available } = await this.entries.balance(storeId);
      if (Math.round(amount * 100) > Math.round(Number(available) * 100)) throw new ConflictException({ code: 'NOT_ENOUGH_MONEY', message: `You can take up to Rs. ${available} now.`, available });
      const p = await this.payouts.add({ storeId, bankAccountId: account.id, amount: amount.toFixed(2), status: 'requested', payBy: payBy(new Date()) });
      await this.entries.add({ storeId, payoutId: p.id, type: 'payout', amount: `-${p.amount}`, reference: p.number });
    });
    return this.balance(userId);
  }

  // ---- finance ----
  async list(f: PayoutFilterDto) {
    const [rows, total] = await this.payouts.list(f);
    const shops = await this.stores.names([...new Set(rows.map((r) => r.storeId))]);
    const items = [];
    for (const p of rows) {
      // `isActive: false` means that the shop has a newer account now.
      const { id: _i, businessId: _b, ...account } = await this.sellers.bankAccount(p.bankAccountId);
      items.push({ ...p, shop: shops.find((s) => s.id === p.storeId)!.name, account, handler: (p.handledBy && (await this.users.find(p.handledBy))?.name) || null });
    }
    return { ...paged(items, total, f), counts: await this.payouts.counts() };
  }
  start(by: string, id: string) { return this.step(by, id, ['requested'], 'start', () => this.payouts.update(id, { status: 'processing', handledBy: by })); }
  paid(by: string, id: string, bankReference: string) {
    return this.step(by, id, ['processing'], 'paid', async (p, owner) => {
      if (await this.payouts.referenceUsed(bankReference)) throw new ConflictException({ code: 'REFERENCE_USED', message: 'This bank reference was already used for another payout.' });
      await this.payouts.update(id, { status: 'paid', bankReference, paidAt: new Date(), handledBy: by });
      await this.notifications.notify(owner, E.PayoutPaid, { number: p.number, amount: p.amount, reference: bankReference });
    }, bankReference);
  }
  /** The money goes back to the available balance. */
  reject(by: string, id: string, reason: string) {
    return this.step(by, id, ['requested', 'processing'], 'reject', async (p, owner) => {
      await this.payouts.update(id, { status: 'rejected', reason, handledBy: by });
      await this.entries.add({ storeId: p.storeId, payoutId: p.id, type: 'payout_returned', amount: p.amount, reference: p.number });
      await this.notifications.notify(owner, E.PayoutRejected, { number: p.number, amount: p.amount, reason });
    }, reason);
  }

  private step(by: string, id: string, from: Payout['status'][], action: string, work: (p: Payout, ownerId: string) => Promise<unknown>, note?: string) {
    return this.tx.run(async () => {
      const p = await this.payouts.locked(id);
      if (!p) throw new NotFoundException({ code: 'PAYOUT_NOT_FOUND', message: 'This payout does not exist.' });
      const owner = await this.sellers.ownerOf(await this.stores.businessOf(p.storeId));
      if (owner === by) throw new ForbiddenException({ code: 'OWN_PAYOUT', message: 'Someone else must handle your own payout.' });
      if (!from.includes(p.status)) throw new ConflictException({ code: 'STATUS', message: 'This is not possible with the current status.', status: p.status });
      await work(p, owner);
      await this.audit.record(by, `payout.${action}`, 'payout', id, note);
      return this.payouts.byId(id);
    });
  }
  private async shop(userId: string) {
    const businessId = await this.sellers.approvedBusinessId(userId);
    return { businessId, storeId: await this.stores.idOf(businessId) };
  }
}
