import { Injectable } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { BuyingRequirement, RequirementMatch } from '../models/requirements.models.js';
import { FOR_SUPPLIER, IS_OPEN, SUPPLIERS, type SupplierRow } from '../pipelines/matching.pipeline.js';

@Injectable()
export class RequirementsRepository extends BaseRepository<BuyingRequirement> {
  constructor(tx: TransactionService) { super(tx, BuyingRequirement); }
  private get matches() { return this.tx.manager.getRepository(RequirementMatch); }

  async add(r: Partial<BuyingRequirement>) { return (await this.repo.insert(r)).identifiers[0].id as string; }
  one(id: string) { return this.repo.findOneBy({ id }); }
  byIds(ids: string[]) { return this.repo.findBy({ id: In(ids) }); }
  locked(id: string) { return this.repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }); }
  update(id: string, change: Partial<BuyingRequirement>) { return this.repo.update({ id }, change); }
  mine(businessId: string, skip: number, take: number) { return this.repo.findAndCount({ where: { businessId }, order: { createdAt: 'DESC', id: 'ASC' }, skip, take }); }
  async countOpen(businessId: string) { return (await this.query<{ n: number }>(`SELECT count(*)::int AS n FROM buying_requirements WHERE business_id = $1 AND closed_at IS NULL AND closes_on >= (now() AT TIME ZONE 'Asia/Colombo')::date`, [businessId]))[0].n; }
  async isOpen(id: string) { return (await this.query(IS_OPEN, [id])).length > 0; }
  async notMatched() { return (await this.repo.find({ where: { matchedAt: IsNull() }, order: { createdAt: 'ASC' }, take: 100, select: { id: true } })).map((r) => r.id); }

  /** All suppliers for a buyer, or only one supplier. */
  suppliers(categoryIds: string[], who: { onlyId?: string; buyerId?: string }) { return this.query<SupplierRow>(SUPPLIERS, [categoryIds, who.onlyId ?? null, who.buyerId ?? null]); }
  async openFor(businessId: string, categoryIds: string[]) {
    const ids = (await this.query<{ id: string }>(FOR_SUPPLIER, [businessId, categoryIds])).map((r) => r.id);
    const rows = await this.byIds(ids);
    return ids.map((id) => rows.find((r) => r.id === id)!);
  }

  matchesOf(requirementIds: string[]) { return this.matches.findBy({ requirementId: In(requirementIds) }); }
  matchOf(requirementId: string, businessId: string) { return this.matches.findOneBy({ requirementId, businessId }); }
  matchesFor(businessId: string, requirementIds: string[]) { return this.matches.findBy({ businessId, requirementId: In(requirementIds) }); }
  saveMatch(m: Pick<RequirementMatch, 'requirementId' | 'businessId'> & Partial<RequirementMatch>) { return this.matches.upsert(m, ['requirementId', 'businessId']); }
}
