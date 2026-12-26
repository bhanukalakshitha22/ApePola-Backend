import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import type { ChangeCategoryDto, NewCategoryDto } from '../dtos/taxonomy.dto.js';
import { CategoriesRepository } from '../repository/categories.repository.js';

@Injectable()
export class TaxonomyService {
  constructor(private readonly categories: CategoriesRepository, private readonly audit: AuditLogsService, private readonly tx: TransactionService) {}
  async tree() {
    const all = await this.categories.allowed();
    const view = (parent: string | null): object[] =>
      all.filter((c) => c.parentId === parent).map((c) => ({ id: c.id, slug: c.slug, name: { en: c.nameEn, si: c.nameSi, ta: c.nameTa }, needsFoodDetails: c.needsFoodDetails, ...(!parent && { children: view(c.id) }) }));
    return view(null);
  }
  // ---- administrator (ADM-01) ----
  all() { return this.categories.all(); }
  async add(by: string, d: NewCategoryDto) {
    const parent = d.parentId ? await this.categories.one(d.parentId) : null;
    if (d.parentId && (!parent || parent.parentId)) throw new BadRequestException({ code: 'PARENT', message: 'Choose a main category.' });
    await this.tx.run(async () => {
      await this.tx.lock('categories');
      if (await this.categories.slugUsed(d.slug)) throw new ConflictException({ code: 'SLUG_USED', message: 'This web address is used already.' });
      const id = await this.categories.add({ parentId: d.parentId ?? null, slug: d.slug, nameEn: d.nameEn, nameSi: d.nameSi, nameTa: d.nameTa, isRestricted: d.isRestricted ?? false, needsFoodDetails: d.needsFoodDetails ?? false, isFresh: d.isFresh ?? false, position: d.position ?? 1000 });
      await this.audit.record(by, 'category.add', 'category', id, d.slug);
    });
    return this.all();
  }
  async change(by: string, id: string, d: ChangeCategoryDto) {
    if (!(await this.categories.one(id))) throw new NotFoundException({ code: 'CATEGORY_NOT_FOUND', message: 'This category does not exist.' });
    const change = Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined));
    if (Object.keys(change).length) await this.tx.run(async () => { await this.categories.update(id, change); await this.audit.record(by, 'category.change', 'category', id, JSON.stringify(change)); });
    return this.all();
  }

  /** The subcategory of a product. `mustBeAllowed` is false when the seller only changes a price or the stock. */
  async productCategory(id: string, mustBeAllowed = true) {
    const sub = await this.categories.one(id);
    const main = sub?.parentId ? await this.categories.one(sub.parentId) : null;
    if (!sub || !main || (mustBeAllowed && (sub.isRestricted || main.isRestricted))) throw new BadRequestException({ code: 'CATEGORY_NOT_ALLOWED', message: 'Choose a subcategory from the list.' });
    return { id: sub.id, needsFoodDetails: main.needsFoodDetails || sub.needsFoodDetails };
  }
  /** Fresh food can be sent back for one day only (D4). */
  async isFresh(subId: string) { const sub = (await this.categories.one(subId))!; return sub.isFresh || (!!sub.parentId && (await this.categories.one(sub.parentId))!.isFresh); }
  async nameOf(id: string) { const c = (await this.categories.one(id))!; return { en: c.nameEn, si: c.nameSi ?? c.nameEn, ta: c.nameTa ?? c.nameEn }; }
  /** The main category and the subcategory, for staff. */
  async pathOf(subId: string) { const sub = (await this.categories.one(subId))!; return [...(sub.parentId ? [await this.nameOf(sub.parentId)] : []), await this.nameOf(subId)]; }
  /** Restricted categories cannot be chosen (PRD-09). */
  async checkMainCategories(ids: string[]) {
    if ((await this.categories.countAllowedMain(ids)) !== new Set(ids).size) throw new BadRequestException({ code: 'CATEGORY_NOT_ALLOWED', message: 'Choose categories from the list.' });
  }
}
