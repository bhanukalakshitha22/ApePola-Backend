import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { CustomFilterDto } from '../dtos/custom-orders.dto.js';
import { OfferStatus } from '../enums/custom-orders.enums.js';
import { CustomOffer, CustomRequest, CustomRequestEvent, CustomRequestFile, CustomSettings } from '../models/custom-orders.models.js';

@Injectable()
export class CustomOrdersRepository extends BaseRepository<CustomRequest> {
  constructor(tx: TransactionService) { super(tx, CustomRequest); }
  private get m() { return this.tx.manager; }
  settings(productId: string) { return this.m.findOneBy(CustomSettings, { productId }); }
  saveSettings(s: CustomSettings) { return this.m.save(CustomSettings, s); }

  async add(r: Partial<CustomRequest>) { const { identifiers } = await this.repo.insert(r); return (await this.byId(identifiers[0].id))!; }
  byId(id: string) { return this.repo.findOneBy({ id }); }
  locked(id: string) { return this.repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }); }
  update(id: string, change: Partial<CustomRequest>) { return this.repo.update({ id }, change); }
  list(who: { userId: string } | { storeId: string }, f: CustomFilterDto) {
    return this.repo.findAndCount({ where: { ...who, ...(f.status && { status: f.status }) }, order: { createdAt: 'DESC', id: 'ASC' }, skip: (f.page - 1) * f.size, take: f.size });
  }
  /** Offers that ended and finished orders are not counted. */
  async open(userId: string) {
    return (await this.query<{ n: number }>(`SELECT count(*)::int AS n FROM custom_requests r WHERE r.user_id = $1 AND (r.status IN ('waiting_seller','question') OR (r.status = 'awaiting_customer'
      AND EXISTS (SELECT 1 FROM custom_offers o WHERE o.request_id = r.id AND o.status = 'open' AND o.valid_until >= (now() AT TIME ZONE 'Asia/Colombo')::date)))`, [userId]))[0].n;
  }

  addFiles(requestId: string, files: { fileKey: string; name: string }[]) { return this.m.insert(CustomRequestFile, files.map((f) => ({ ...f, requestId }))); }
  files(ids: string[]) { return this.m.findBy(CustomRequestFile, { requestId: In(ids) }); }
  addEvent(e: Partial<CustomRequestEvent>) { return this.m.insert(CustomRequestEvent, e); }
  events(ids: string[]) { return this.m.find(CustomRequestEvent, { where: { requestId: In(ids) }, order: { createdAt: 'ASC' } }); }

  addOffer(o: Partial<CustomOffer>) { return this.m.insert(CustomOffer, o); }
  /** Newest first. */
  offers(ids: string[]) { return this.m.find(CustomOffer, { where: { requestId: In(ids) }, order: { createdAt: 'DESC' } }); }
  setOffer(requestId: string, status: OfferStatus) { return this.m.update(CustomOffer, { requestId, status: In([OfferStatus.Open, OfferStatus.Accepted]) }, { status }); }
}
