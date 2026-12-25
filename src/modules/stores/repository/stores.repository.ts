import { Injectable } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { StoreFilterDto } from '../dtos/stores.dto.js';
import { PickupLocation } from '../models/pickup-location.model.js';
import { Store } from '../models/store.model.js';
import { storeSearch } from '../pipelines/store-search.pipeline.js';

@Injectable()
export class StoresRepository extends BaseRepository<Store> {
  constructor(tx: TransactionService) { super(tx, Store); }
  ofBusiness(businessId: string) { return this.repo.findOneBy({ businessId }); }
  byId(id: string) { return this.repo.findOneBy({ id }); }
  publicBySlug(slug: string) { return this.repo.findOneBy({ slug, isActive: true }); }
  publicByQr(qrCode: string) { return this.repo.findOneBy({ qrCode, isActive: true }); }
  slugUsed(slug: string) { return this.repo.existsBy({ slug }); }
  save(s: Partial<Store>) { return this.repo.save(s); }
  update(id: string, change: Partial<Store>) { return this.repo.update({ id }, change as never); }
  search(f: StoreFilterDto) { return storeSearch(this.repo, f); }
  /** Adds or takes away reviews in one step, so two at the same moment both count. */
  addRating(id: string, n: number, stars: number) { return this.query('UPDATE stores SET review_count = review_count + $2, review_stars = review_stars + $3 WHERE id = $1', [id, n, stars]); }
  byIds(ids: string[]) { return this.repo.findBy({ id: In(ids) }); }
  pickupsByIds(ids: string[]) { return this.tx.manager.findBy(PickupLocation, { id: In(ids) }); }
  pickupsOf(storeIds: string[]) { return this.tx.manager.find(PickupLocation, { where: { storeId: In(storeIds), removedAt: IsNull() }, order: { createdAt: 'ASC' } }); }
  removePickup(id: string) { return this.tx.manager.update(PickupLocation, { id }, { removedAt: new Date() }); }
  pickups(storeId: string) { return this.tx.manager.find(PickupLocation, { where: { storeId, removedAt: IsNull() }, order: { createdAt: 'ASC' } }); }
  savePickup(p: Partial<PickupLocation>) { return this.tx.manager.save(PickupLocation, p); }
}
