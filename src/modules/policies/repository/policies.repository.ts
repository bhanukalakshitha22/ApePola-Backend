import { Injectable } from '@nestjs/common';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { PolicySlug } from '../enums/policies.enums.js';
import { PolicyPage } from '../models/policies.models.js';

@Injectable()
export class PoliciesRepository extends BaseRepository<PolicyPage> {
  constructor(tx: TransactionService) { super(tx, PolicyPage); }
  /** The newest version of every page that is written. */
  newest() { return this.repo.createQueryBuilder('p').distinctOn(['p.slug']).orderBy('p.slug').addOrderBy('p.version', 'DESC').getMany(); }
  page(slug: PolicySlug) { return this.repo.findOne({ where: { slug }, order: { version: 'DESC' } }); }
  versions(slug: PolicySlug) { return this.repo.find({ where: { slug }, order: { version: 'DESC' } }); }
  add(p: Partial<PolicyPage>) { return this.repo.insert(p); }
}
