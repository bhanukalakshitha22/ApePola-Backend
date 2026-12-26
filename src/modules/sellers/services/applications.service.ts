import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { parseContact } from '../../../common/validators/index.js';
import { env } from '../../../config/env.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { StorageService, type Upload } from '../../../services/storage/storage.service.js';
import { CodePurpose } from '../../auth/enums/code-purpose.enum.js';
import { AuthService } from '../../auth/services/auth.service.js';
import { CodesService } from '../../auth/services/codes.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import { GeoService } from '../../geo/services/geo.service.js';
import { PolicySlug } from '../../policies/enums/policies.enums.js';
import { PoliciesService } from '../../policies/services/policies.service.js';
import { StoresService } from '../../stores/services/stores.service.js';
import { SubscriptionService } from '../../subscription/services/subscription.service.js';
import { TaxonomyService } from '../../taxonomy/services/taxonomy.service.js';
import { UsersService } from '../../users/services/users.service.js';
import type { ApplicationDto, ChangeBankAccountDto, ConfirmApplicationDto, HelpOwnerDto, IdentityDto } from '../dtos/sellers.dto.js';
import { ApplicationStatus, BusinessKind, CheckStatus, DocumentType } from '../enums/sellers.enums.js';
import type { BankAccount, Business } from '../models/sellers.models.js';
import { SellersRepository } from '../repository/sellers.repository.js';
import { canEdit, checkStep, requiredDocuments } from '../validators/application-rules.js';
import { VerificationService } from './verification.service.js';

/** What the seller does. The administrator's side is in reviews.service.ts. */
@Injectable()
export class ApplicationsService {
  constructor(
    private readonly sellers: SellersRepository, private readonly verification: VerificationService, private readonly stores: StoresService, private readonly subscriptions: SubscriptionService,
    private readonly geo: GeoService, private readonly taxonomy: TaxonomyService, private readonly users: UsersService, private readonly auth: AuthService, private readonly codes: CodesService,
    private readonly audit: AuditLogsService, private readonly storage: StorageService, private readonly tx: TransactionService, private readonly policies: PoliciesService,
  ) {}

  /** The owner sees statuses and reasons, but no file links and only the end of the account number. */
  async view(ownerId: string) {
    const b = await this.need(ownerId);
    const [docs, banks, categoryIds, hasStore, plan] = await Promise.all([this.sellers.documents(b.id), this.sellers.bankAccounts(b.id), this.sellers.categories(b.id), this.stores.exists(b.id), this.subscriptions.current(b.id)]);
    return {
      id: b.id, status: b.status, reason: b.statusReason, kind: b.kind, businessName: b.name, ownerName: b.ownerName, nicNumber: b.nicNumber, brNumber: b.brNumber, districtId: b.districtId, submittedAt: b.submittedAt, categoryIds, plan,
      documents: requiredDocuments(b.kind, hasStore).concat(docs.map((d) => d.type)).filter((t, i, all) => all.indexOf(t) === i).map((type) => { const d = docs.find((x) => x.type === type); return { type, status: d?.status ?? 'missing', reason: d?.reason ?? null, checkedAt: d?.reviewedAt ?? null }; }),
      bankAccounts: banks.filter((x) => x.status !== 'replaced').map((x) => ({ bank: x.bank, branch: x.branch, accountName: x.accountName, last4: x.accountNumber.slice(-4), status: x.status, reason: x.reason, isActive: x.isActive })),
      shop: hasStore ? await this.stores.mine(b.id) : null,
    };
  }

  async save(ownerId: string, dto: ApplicationDto) {
    await this.geo.checkDistrict(dto.districtId);
    if (dto.shop) await this.taxonomy.checkMainCategories(dto.shop.categoryIds);
    await this.tx.run(async () => {
      await this.tx.lock(`application:${ownerId}`);
      const old = await this.sellers.ofOwner(ownerId);
      if (old) this.mustBeEditable(await this.lock(old.id));
      if (old && !dto.shop && (await this.stores.exists(old.id))) throw new UnprocessableEntityException({ code: 'SHOP_NEEDED', message: 'This application already has a shop. Send the shop details too.' });
      const b = await this.sellers.save({ ...(old ? { id: old.id } : { status: ApplicationStatus.Draft }), ownerUserId: ownerId, kind: dto.kind, name: dto.businessName, ownerName: dto.ownerName, nicNumber: dto.nicNumber, brNumber: dto.brNumber ?? null, districtId: dto.districtId });
      if (old) await this.verification.checkAgain(b.id, this.changed(old, dto));
      if (dto.shop) {
        await this.sellers.setCategories(b.id, dto.shop.categoryIds);
        await this.stores.saveDraft(b.id, { name: dto.shop.name, description: JSON.parse(JSON.stringify(dto.shop.description)), districtId: dto.districtId, pickup: dto.shop.pickup });
        if (dto.shop.bankAccount) await this.savePendingBank(b.id, dto.shop.bankAccount);
      }
    });
    return this.view(ownerId);
  }

  /** A new file replaces the old one and is checked again (SEL-12). */
  async upload(ownerId: string, type: DocumentType, file: Upload) {
    const { id } = await this.need(ownerId);
    const key = await this.storage.save('private', `businesses/${id}`, file, 'document');
    try {
      await this.tx.run(async () => {
        const b = await this.lock(id);
        const old = await this.sellers.documentOf(id, type);
        // An approved shop must not go offline because of a second upload, so its approved documents stay.
        if (!canEdit(b.status) && !(b.status === ApplicationStatus.Approved && old?.status !== CheckStatus.Approved)) throw new ConflictException({ code: 'NOT_EDITABLE', message: 'You cannot change this document now.' });
        await this.sellers.saveDocument({ ...(old && { id: old.id }), businessId: id, type, fileKey: key, status: CheckStatus.Pending, reason: null, reviewedBy: null, reviewedAt: null });
        await this.verification.refresh(b);
        if (old) await this.tx.afterCommit(() => this.storage.remove('private', old.fileKey));
      });
    } catch (e) {
      await this.storage.remove('private', key);
      throw e;
    }
    return this.view(ownerId);
  }

  async submit(ownerId: string, termsVersion?: number) {
    await this.send(ownerId, termsVersion);
    return this.view(ownerId);
  }
  private async send(ownerId: string, read?: number) {
    const { id } = await this.need(ownerId);
    await this.tx.run(async () => {
      const b = await this.lock(id);
      checkStep(b.status, ApplicationStatus.Submitted);
      const docs = await this.sellers.documents(id);
      const hasStore = await this.stores.exists(id);
      // Finance may have refused the account, and then a new one is needed.
      if (hasStore && !(await this.sellers.bankAccounts(id)).some((a) => a.isActive || a.status === CheckStatus.Pending)) throw new UnprocessableEntityException({ code: 'BANK_NEEDED', message: 'Add your bank account first.' });
      const needed = requiredDocuments(b.kind, hasStore).filter((t) => !docs.some((d) => d.type === t && d.status !== CheckStatus.Rejected));
      if (needed.length) throw new UnprocessableEntityException({ code: 'DOCUMENTS_NEEDED', message: 'Send these documents first.', documents: needed });
      // Before the terms are on the website, there is no text that could have changed.
      const terms = await this.policies.version(PolicySlug.SellerTerms);
      if (terms && terms !== read) throw new ConflictException({ code: 'TERMS_CHANGED', message: 'The seller terms are new. Please read them, and send again.' });
      await this.sellers.update(id, { status: ApplicationStatus.Submitted, statusReason: null, submittedAt: new Date(), termsVersion: terms ? `v${terms}` : env.TERMS_VERSION, termsAcceptedAt: new Date() });
    });
  }

  /** For an approved seller. The shop is hidden until the new details are checked (SEL-12, SEL-13). */
  async changeIdentity(ownerId: string, dto: IdentityDto) {
    const { id } = await this.need(ownerId);
    await this.tx.run(async () => {
      const b = await this.lock(id);
      this.mustBeApproved(b);
      const types = this.changed(b, dto);
      await this.sellers.update(id, { kind: dto.kind, ownerName: dto.ownerName, nicNumber: dto.nicNumber, brNumber: dto.brNumber ?? null });
      await this.verification.checkAgain(id, types);
      await this.verification.refresh({ ...b, kind: dto.kind });
      if (types.length) await this.audit.record(ownerId, 'seller.identity.change', 'business', id);
    });
    return this.view(ownerId);
  }

  async askBankCode(ownerId: string) {
    this.mustBeApproved(await this.need(ownerId));
    await this.codes.send((await this.users.find(ownerId))!, CodePurpose.ChangeBankAccount);
  }
  /** Payouts keep going to the old account until finance approves the new one (SEL-06). */
  async changeBankAccount(ownerId: string, dto: ChangeBankAccountDto) {
    const { id } = await this.need(ownerId);
    await this.tx.run(async () => {
      const b = await this.lock(id);
      this.mustBeApproved(b);
      if (!(await this.stores.exists(id))) throw new ConflictException({ code: 'NO_STORE', message: 'A business that only buys needs no bank account.' });
      await this.codes.check(ownerId, CodePurpose.ChangeBankAccount, dto.code);
      await this.savePendingBank(id, dto);
      await this.audit.record(ownerId, 'bank_account.change', 'business', id);
    });
    return this.view(ownerId);
  }

  // ---- staff help someone fill in the form (SEL-07) ----
  async helpOwner(staffId: string, dto: HelpOwnerDto) {
    const contact = parseContact(dto.contact)!;
    return this.tx.run(async () => {
      await this.tx.lock(`contact:${contact.value}`);
      const old = await this.users.findByContact(contact);
      const userId = old?.id ?? (await this.auth.createForSomeone(dto.name, contact, dto.language));
      await this.audit.record(staffId, 'application.help', 'user', userId);
      return { userId };
    });
  }
  async askOwnerToConfirm(staffId: string, ownerId: string) {
    const b = await this.need(ownerId);
    checkStep(b.status, ApplicationStatus.Submitted);
    await this.codes.send((await this.users.find(ownerId))!, CodePurpose.ConfirmApplication);
    await this.audit.record(staffId, 'application.ask_owner', 'business', b.id);
  }
  /** Only the owner can send it, with their own code. */
  async confirmByOwner(dto: ConfirmApplicationDto) {
    const user = await this.users.findByContact(parseContact(dto.contact)!);
    if (!user || user.suspendedAt) throw CodesService.wrong();
    await this.tx.run(async () => {
      await this.codes.check(user.id, CodePurpose.ConfirmApplication, dto.code);
      if (!user.verifiedAt) await this.users.markVerified(user.id);
      await this.send(user.id, dto.termsVersion);
    });
    return { status: ApplicationStatus.Submitted };
  }

  /** For other modules and the seller's own pages. */
  /** Whom to tell about this business. */
  async ownerOf(businessId: string) { return (await this.sellers.byId(businessId))!.ownerUserId; }
  async activeBankAccount(businessId: string) { return (await this.sellers.bankAccounts(businessId)).find((x) => x.isActive) ?? null; }
  async bankAccount(id: string) { const a = (await this.sellers.bankAccount(id))!; return { id: a.id, businessId: a.businessId, bank: a.bank, branch: a.branch, accountName: a.accountName, accountNumber: a.accountNumber, isActive: a.isActive }; }
  async approvedBusinessId(ownerId: string) { const b = await this.need(ownerId); this.mustBeApproved(b); return b.id; }

  private changed(old: Business, dto: IdentityDto) {
    const owner = old.ownerName !== dto.ownerName || old.nicNumber !== dto.nicNumber;
    // The BR certificate shows the owner's name too.
    return [...(owner ? [DocumentType.Nic] : []), ...(owner || old.brNumber !== (dto.brNumber ?? null) || (old.kind !== dto.kind && dto.kind === BusinessKind.Registered) ? [DocumentType.Br] : [])];
  }
  /** A change is a new record, so finance can never approve other numbers than they saw. */
  private async savePendingBank(businessId: string, d: Pick<BankAccount, 'bank' | 'branch' | 'accountName' | 'accountNumber'>) {
    const old = await this.sellers.pendingBankAccount(businessId);
    if (old && old.bank === d.bank && old.branch === d.branch && old.accountName === d.accountName && old.accountNumber === d.accountNumber) return;
    if (old) await this.sellers.saveBankAccount({ id: old.id, status: CheckStatus.Replaced });
    await this.sellers.saveBankAccount({ businessId, bank: d.bank, branch: d.branch, accountName: d.accountName, accountNumber: d.accountNumber, status: CheckStatus.Pending });
  }
  private async need(ownerId: string) {
    const b = await this.sellers.ofOwner(ownerId);
    if (!b) throw new NotFoundException({ code: 'NO_APPLICATION', message: 'There is no seller application yet.' });
    return b;
  }
  private async lock(id: string) { return (await this.sellers.locked(id))!; }
  private mustBeEditable(b: Business) { if (!canEdit(b.status)) throw new ConflictException({ code: 'NOT_EDITABLE', message: 'This application cannot be changed now.' }); }
  private mustBeApproved(b: Business) { if (b.status !== ApplicationStatus.Approved) throw new ConflictException({ code: 'NOT_APPROVED', message: 'Your application is not approved yet.' }); }
}
