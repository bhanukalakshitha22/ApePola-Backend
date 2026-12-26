import { createHash } from 'node:crypto';
import { ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { StorageService } from '../../../services/storage/storage.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import { NotificationEvent } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { SubscriptionService } from '../../subscription/services/subscription.service.js';
import type { BankFilterDto, SellerFilterDto } from '../dtos/sellers.dto.js';
import { ApplicationStatus as S, CheckStatus } from '../enums/sellers.enums.js';
import { SellersRepository } from '../repository/sellers.repository.js';
import { checkStep, isVerified } from '../validators/application-rules.js';
import { UsersService } from '../../users/services/users.service.js';
import { ApplicationsService } from './applications.service.js';
import { VerificationService } from './verification.service.js';

/** Changes with every new file, and says nothing about where the file is. */
const versionOf = (fileKey: string) => createHash('sha256').update(fileKey).digest('hex').slice(0, 16);

/** What administrators and finance officers do. Every decision is recorded (ADM-03). */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly sellers: SellersRepository, private readonly applications: ApplicationsService, private readonly verification: VerificationService, private readonly subscriptions: SubscriptionService, private readonly users: UsersService,
    private readonly notifications: NotificationsService, private readonly audit: AuditLogsService, private readonly storage: StorageService, private readonly tx: TransactionService,
  ) {}

  async list(f: SellerFilterDto) {
    const [rows, total] = await this.sellers.list(f);
    const docs = await this.sellers.documentsOf(rows.map((b) => b.id));
    const items = rows.map((b) => {
      const mine = docs.filter((d) => d.businessId === b.id);
      return {
        id: b.id, name: b.name, ownerName: b.ownerName, kind: b.kind, districtId: b.districtId, status: b.status, reason: b.statusReason, submittedAt: b.submittedAt,
        documentsToCheck: mine.filter((d) => d.status === CheckStatus.Pending).length, isVerified: isVerified(b.kind, mine),
      };
    });
    return { ...paged(items, total, f), counts: await this.sellers.counts() };
  }
  async one(id: string) {
    const b = await this.sellers.byId(id);
    if (!b) throw this.missing();
    const docs = await this.sellers.documents(id);
    const owner = (await this.users.find(b.ownerUserId))!;
    return { ...(await this.applications.view(b.ownerUserId)), ownerUserId: b.ownerUserId, contact: { phone: owner.phone, email: owner.email }, documentIds: Object.fromEntries(docs.map((d) => [d.type, d.id])) };
  }

  async decide(by: string, id: string, to: S.UnderReview | S.Approved | S.Rejected | S.MoreInfo, reason?: string) {
    await this.tx.run(async () => {
      const b = await this.locked(id, by);
      checkStep(b.status, to);
      if (to === S.Approved && !isVerified(b.kind, await this.sellers.documents(id))) throw new UnprocessableEntityException({ code: 'DOCUMENTS_NOT_APPROVED', message: 'Approve the documents first.' });
      await this.sellers.update(id, { status: to, statusReason: reason ?? null });
      if (to === S.Approved) await this.subscriptions.startStandard(id);
      await this.verification.refresh({ ...b, status: to });
      await this.audit.record(by, `application.${to}`, 'business', id, reason);
      const event = { [S.Approved]: NotificationEvent.ApplicationApproved, [S.Rejected]: NotificationEvent.ApplicationRejected, [S.MoreInfo]: NotificationEvent.ApplicationMoreInfo, [S.UnderReview]: null }[to];
      if (event) await this.notifications.notify(b.ownerUserId, event, { name: b.name, reason: reason ?? '' });
    });
    return this.one(id);
  }

  /** Also takes back an earlier approval. The badge and shop change at once (SEL-11). */
  async decideDocument(by: string, documentId: string, approve: boolean, reason?: string, version?: string) {
    const found = await this.sellers.document(documentId);
    if (!found) throw this.missing();
    await this.tx.run(async () => {
      const b = await this.locked(found.businessId, by);
      if (![S.UnderReview, S.Approved].includes(b.status)) throw new ConflictException({ code: 'NOT_IN_REVIEW', message: 'Start the review first.' });
      const d = (await this.sellers.document(documentId))!;
      // The seller sent another file while this page was open.
      if (d.fileKey !== found.fileKey || (version && version !== versionOf(d.fileKey))) throw new ConflictException({ code: 'FILE_CHANGED', message: 'The seller sent a new file. Open it again.' });
      await this.sellers.updateDocument(d.id, { status: approve ? CheckStatus.Approved : CheckStatus.Rejected, reason: approve ? null : reason, reviewedBy: by, reviewedAt: new Date() });
      await this.verification.refresh(b);
      await this.audit.record(by, `document.${approve ? 'approve' : 'reject'}.${d.type}`, 'business', b.id, reason);
      if (!approve) await this.notifications.notify(b.ownerUserId, NotificationEvent.DocumentRejected, { reason: reason! });
    });
    return this.one(found.businessId);
  }
  /** Opening a NIC copy is recorded too (QLT-04). */
  async documentLink(by: string, documentId: string) {
    const d = await this.sellers.document(documentId);
    if (!d) throw this.missing();
    await this.audit.record(by, `document.open.${d.type}`, 'business', d.businessId);
    return { ...(await this.storage.privateLink(d.fileKey)), version: versionOf(d.fileKey) };
  }

  async bankAccounts(f: BankFilterDto) {
    const [rows, total] = await this.sellers.bankAccountList(f.status, (f.page - 1) * f.size, f.size);
    const items = await Promise.all(rows.map(async (a) => {
      const b = (await this.sellers.byId(a.businessId))!;
      return { id: a.id, businessId: b.id, businessName: b.name, ownerName: b.ownerName, bank: a.bank, branch: a.branch, accountName: a.accountName, accountNumber: a.accountNumber, status: a.status, reason: a.reason, createdAt: a.createdAt };
    }));
    return paged(items, total, f);
  }
  async decideBankAccount(by: string, accountId: string, approve: boolean, reason?: string) {
    const found = await this.sellers.bankAccount(accountId);
    if (!found) throw this.missing();
    return this.tx.run(async () => {
      const b = await this.locked(found.businessId, by);
      const a = (await this.sellers.bankAccount(accountId))!;
      if (a.status === CheckStatus.Replaced) throw new ConflictException({ code: 'ACCOUNT_CHANGED', message: 'The seller changed this account. Open the new one.' });
      if (a.status !== CheckStatus.Pending) throw new ConflictException({ code: 'ALREADY_DECIDED', message: 'This account was already checked.' });
      if (approve) await this.sellers.replaceActiveBankAccount(b.id);
      await this.sellers.saveBankAccount({ id: a.id, status: approve ? CheckStatus.Approved : CheckStatus.Rejected, reason: approve ? null : reason, isActive: approve, ...(approve && { approvedBy: by, approvedAt: new Date() }) });
      await this.audit.record(by, `bank_account.${approve ? 'approve' : 'reject'}`, 'business', b.id, reason);
      await this.notifications.notify(b.ownerUserId, approve ? NotificationEvent.BankAccountApproved : NotificationEvent.BankAccountRejected, { last4: a.accountNumber.slice(-4), reason: reason ?? '' });
      return { id: a.id, status: approve ? CheckStatus.Approved : CheckStatus.Rejected };
    });
  }

  private async locked(id: string, by: string) {
    const b = await this.sellers.locked(id);
    if (!b) throw this.missing();
    if (b.ownerUserId === by) throw new ForbiddenException({ code: 'OWN_APPLICATION', message: 'Someone else must check your own business.' });
    return b;
  }
  private missing() { return new NotFoundException({ code: 'NOT_FOUND', message: 'This does not exist.' }); }
}
