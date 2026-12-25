import { Injectable } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { Category } from '../models/category.model.js';

@Injectable()
export class CategoriesRepository extends BaseRepository<Category> {
  constructor(tx: TransactionService) { super(tx, Category); }
  allowed() { return this.repo.find({ where: { isRestricted: false }, order: { position: 'ASC' } }); }
  all() { return this.repo.find({ order: { parentId: { direction: 'ASC', nulls: 'FIRST' }, position: 'ASC', nameEn: 'ASC' } }); }
  slugUsed(slug: string) { return this.repo.existsBy({ slug }); }
  async add(c: Partial<Category>) { return (await this.repo.insert(c)).identifiers[0].id as string; }
  update(id: string, change: Partial<Category>) { return this.repo.update({ id }, change); }
  one(id: string) { return this.repo.findOneBy({ id }); }
  countAllowedMain(ids: string[]) { return this.repo.count({ where: { id: In(ids), parentId: IsNull(), isRestricted: false } }); }
}
