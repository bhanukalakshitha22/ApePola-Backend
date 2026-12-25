import { Injectable } from '@nestjs/common';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { PolicySlug } from '../enums/content.enums.js';
import { Banner, FeaturedProduct, PolicyPage } from '../models/content.models.js';

@Injectable()
export class ContentRepository extends BaseRepository<Banner> {
  constructor(tx: TransactionService) { super(tx, Banner); }
  private get m() { return this.tx.manager; }
  banners() { return this.repo.find({ order: { position: 'ASC', startsAt: 'DESC', id: 'ASC' } }); }
  banner(id: string) { return this.repo.findOneBy({ id }); }
  saveBanner(b: Partial<Banner>) { return this.repo.save(b); }
  removeBanner(id: string) { return this.repo.delete({ id }); }
  async featured() { return (await this.m.find(FeaturedProduct, { order: { position: 'ASC' } })).map((f) => f.productId); }
  async setFeatured(ids: string[]) {
    await this.m.createQueryBuilder().delete().from(FeaturedProduct).execute();
    if (ids.length) await this.m.insert(FeaturedProduct, ids.map((productId, position) => ({ productId, position })));
  }
  page(slug: PolicySlug) { return this.m.findOne(PolicyPage, { where: { slug }, order: { version: 'DESC' } }); }
  versions(slug: PolicySlug) { return this.m.find(PolicyPage, { where: { slug }, order: { version: 'DESC' } }); }
  addPage(p: Partial<PolicyPage>) { return this.m.insert(PolicyPage, p); }
}
