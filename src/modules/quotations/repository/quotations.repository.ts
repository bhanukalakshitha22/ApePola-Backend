import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { QuotationStatus } from '../enums/quotations.enums.js';
import { Inquiry, InquiryItem, Quotation, QuotationItem } from '../models/quotations.models.js';

@Injectable()
export class QuotationsRepository extends BaseRepository<Quotation> {
  constructor(tx: TransactionService) { super(tx, Quotation); }
  private get m() { return this.tx.manager; }

  async addInquiry(q: Partial<Inquiry>, items: Partial<InquiryItem>[]) {
    const id = (await this.m.insert(Inquiry, q)).identifiers[0].id as string;
    await this.m.insert(InquiryItem, items.map((i, position) => ({ ...i, inquiryId: id, position })));
    return id;
  }
  inquiries(conversationId: string) { return this.m.find(Inquiry, { where: { conversationId }, order: { createdAt: 'DESC' } }); }
  inquiryItems(ids: string[]) { return this.m.find(InquiryItem, { where: { inquiryId: In(ids) }, order: { position: 'ASC' } }); }
  hasInquiry(id: string, conversationId: string) { return this.m.existsBy(Inquiry, { id, conversationId }); }

  /** The earlier open one is replaced (B2B-12). */
  async add(q: Partial<Quotation>, items: Partial<QuotationItem>[]) {
    await this.repo.update({ conversationId: q.conversationId, status: QuotationStatus.Open }, { status: QuotationStatus.Replaced });
    const id = (await this.repo.insert(q)).identifiers[0].id as string;
    await this.m.insert(QuotationItem, items.map((i, position) => ({ ...i, quotationId: id, position })));
    return (await this.one(id))!;
  }
  one(id: string) { return this.repo.findOneBy({ id }); }
  of(conversationId: string) { return this.repo.find({ where: { conversationId }, order: { createdAt: 'DESC', id: 'ASC' } }); }
  items(ids: string[]) { return this.m.find(QuotationItem, { where: { quotationId: In(ids) }, order: { position: 'ASC' } }); }
  update(id: string, change: Partial<Quotation>) { return this.repo.update({ id }, change); }
}
