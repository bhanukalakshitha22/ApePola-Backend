import { Injectable } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { DirectoryDto } from '../dtos/b2b.dto.js';
import { B2bProfile, BusinessBlock, WholesaleOffer, WholesalePriceTier } from '../models/b2b.models.js';
import { type BusinessCard, CARDS, directory, IS_ACTIVE, OFFERS_FOR_OTHERS } from '../pipelines/directory.pipeline.js';

@Injectable()
export class B2bRepository extends BaseRepository<WholesaleOffer> {
  constructor(tx: TransactionService) { super(tx, WholesaleOffer); }
  private get m() { return this.tx.manager; }

  // ---- businesses ----
  async active(ids: string[]) { return new Set((await this.query<{ id: string }>(IS_ACTIVE, [ids])).map((r) => r.id)); }
  search(f: DirectoryDto, me: string) { const { sql, params } = directory(f, me); return this.query<BusinessCard>(sql, params); }
  async cards(ids: string[]) { return ids.length ? this.query<BusinessCard>(CARDS, [ids]) : []; }
  profile(businessId: string) { return this.m.findOneBy(B2bProfile, { businessId }); }
  saveProfile(p: B2bProfile) { return this.m.upsert(B2bProfile, p, ['businessId']); }

  // ---- blocks ----
  /** Blocks between these two, in both directions. */
  blocks(a: string, b: string) { return this.m.findBy(BusinessBlock, [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }]); }
  blockedBy(blockerId: string) { return this.m.find(BusinessBlock, { where: { blockerId }, order: { createdAt: 'DESC' } }); }
  block(blockerId: string, blockedId: string) { return this.query('INSERT INTO business_blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [blockerId, blockedId]); }
  unblock(blockerId: string, blockedId: string) { return this.m.delete(BusinessBlock, { blockerId, blockedId }); }

  // ---- offers ----
  mine(businessId: string) { return this.repo.find({ where: { businessId, removedAt: IsNull() }, order: { createdAt: 'ASC', id: 'ASC' } }); }
  offer(id: string) { return this.repo.findOneBy({ id, removedAt: IsNull() }); }
  async visibleIds(businessId: string) { return (await this.query<{ id: string }>(OFFERS_FOR_OTHERS, [businessId])).map((r) => r.id); }
  offers(ids: string[]) { return this.repo.find({ where: { id: In(ids) }, order: { createdAt: 'ASC', id: 'ASC' } }); }
  tiers(offerIds: string[]) { return this.m.find(WholesalePriceTier, { where: { offerId: In(offerIds) }, order: { minQty: 'ASC' } }); }
  async save(o: Partial<WholesaleOffer>, tiers: { minQty: number; unitPrice: string }[]) {
    const { id } = await this.repo.save(o);
    await this.m.delete(WholesalePriceTier, { offerId: id });
    await this.m.insert(WholesalePriceTier, tiers.map((t) => ({ offerId: id, ...t })));
    return id!;
  }
  update(id: string, change: Partial<WholesaleOffer>) { return this.repo.update({ id }, change); }
}
