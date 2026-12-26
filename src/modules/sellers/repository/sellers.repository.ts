import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { SellerFilterDto } from '../dtos/sellers.dto.js';
import type { DocumentType } from '../enums/sellers.enums.js';
import { BankAccount, Business, BusinessCategory, BusinessDocument } from '../models/sellers.models.js';
import { sellerCounts, sellerList } from '../pipelines/seller-list.pipeline.js';

@Injectable()
export class SellersRepository extends BaseRepository<Business> {
  constructor(tx: TransactionService) { super(tx, Business); }
  private get docs() { return this.tx.manager.getRepository(BusinessDocument); }
  private get banks() { return this.tx.manager.getRepository(BankAccount); }

  ofOwner(ownerUserId: string) { return this.repo.findOneBy({ ownerUserId }); }
  byId(id: string) { return this.repo.findOneBy({ id }); }
  /** Two people cannot decide about the same business at the same moment. */
  locked(id: string) { return this.repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }); }
  save(b: Partial<Business>) { return this.repo.save(b); }
  update(id: string, change: Partial<Business>) { return this.repo.update({ id }, change); }
  list(f: SellerFilterDto) { return sellerList(this.repo, f); }
  counts() { return sellerCounts(this.repo); }

  async categories(businessId: string) { return (await this.tx.manager.findBy(BusinessCategory, { businessId })).map((c) => c.categoryId); }
  async setCategories(businessId: string, ids: string[]) {
    await this.tx.manager.delete(BusinessCategory, { businessId });
    if (ids.length) await this.tx.manager.insert(BusinessCategory, ids.map((categoryId) => ({ businessId, categoryId })));
  }

  documents(businessId: string) { return this.docs.find({ where: { businessId }, order: { type: 'ASC' } }); }
  documentsOf(businessIds: string[]) { return this.docs.findBy({ businessId: In(businessIds) }); }
  document(id: string) { return this.docs.findOneBy({ id }); }
  documentOf(businessId: string, type: DocumentType) { return this.docs.findOneBy({ businessId, type }); }
  saveDocument(d: Partial<BusinessDocument>) { return this.docs.save(d); }
  updateDocument(id: string, change: Partial<BusinessDocument>) { return this.docs.update({ id }, change); }

  bankAccounts(businessId: string) { return this.banks.find({ where: { businessId }, order: { createdAt: 'DESC' } }); }
  bankAccount(id: string) { return this.banks.findOneBy({ id }); }
  pendingBankAccount(businessId: string) { return this.banks.findOneBy({ businessId, status: 'pending' as never }); }
  saveBankAccount(b: Partial<BankAccount>) { return this.banks.save(b); }
  replaceActiveBankAccount(businessId: string) { return this.banks.update({ businessId, isActive: true }, { isActive: false, status: 'replaced' }); }
  bankAccountList(status: string, skip: number, take: number) { return this.banks.findAndCount({ where: { status: status as never }, order: { createdAt: 'ASC' }, skip, take }); }
}
