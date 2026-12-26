import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { CustomFilterDto } from '../dtos/custom-orders.dto.js';
import { OfferStatus, WaitingFor } from '../enums/custom-orders.enums.js';
import { CustomOffer, CustomRequest, CustomRequestEvent, CustomRequestFile, CustomSettings } from '../models/custom-orders.models.js';
import { WAITING_FOR } from '../pipelines/request-list.pipeline.js';

type Who = { userId: string } | { storeId: string };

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
  /** The newest first. Those that wait for the shop come oldest first. */
  list(who: Who, f: CustomFilterDto) {
    const q = this.of(who);
    if (f.status) q.andWhere('r.status = :status', { status: f.status });
    if (f.waitingFor) q.andWhere(`${WAITING_FOR} = :next`, { next: f.waitingFor });
    return q.orderBy('r.createdAt', f.waitingFor === WaitingFor.Seller ? 'ASC' : 'DESC').addOrderBy('r.id').skip((f.page - 1) * f.size).take(f.size).getManyAndCount();
  }
  async counts(who: Who) {
    const rows: { next: WaitingFor; n: string }[] = await this.of(who).select(WAITING_FOR, 'next').addSelect('count(*)', 'n').groupBy('1').getRawMany();
    return Object.fromEntries(Object.values(WaitingFor).map((x) => [x, Number(rows.find((r) => r.next === x)?.n ?? 0)]));
  }
  private of(who: Who) { return this.repo.createQueryBuilder('r').where('userId' in who ? 'r.userId = :id' : 'r.storeId = :id', { id: Object.values(who)[0] }); }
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
