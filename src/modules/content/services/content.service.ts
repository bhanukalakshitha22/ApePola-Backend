import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { StorageService, type Upload } from '../../../services/storage/storage.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import { CatalogService } from '../../products/services/catalog.service.js';
import type { BannerDto, PolicyDto } from '../dtos/content.dto.js';
import { PolicySlug } from '../enums/content.enums.js';
import type { Banner } from '../models/content.models.js';
import { ContentRepository } from '../repository/content.repository.js';

/** Home page and policy pages (PRO-03, ADM-01). */
@Injectable()
export class ContentService {
  constructor(private readonly content: ContentRepository, private readonly catalog: CatalogService, private readonly storage: StorageService, private readonly audit: AuditLogsService, private readonly tx: TransactionService) {}

  // ---- public ----
  /** A featured product that is hidden or sold by a closed account disappears by itself. */
  async home(now = new Date()) {
    const banners = (await this.content.banners()).filter((b) => b.isActive && b.startsAt <= now && (!b.endsAt || b.endsAt > now));
    return { banners: banners.map((b) => ({ id: b.id, title: b.title, imageUrl: this.storage.publicUrl(b.imageKey), link: b.link })), featured: await this.catalog.some(await this.content.featured()) };
  }
  async page(slug: PolicySlug) {
    const p = await this.content.page(slug);
    if (!p) throw new NotFoundException({ code: 'PAGE_NOT_FOUND', message: 'This page is not written yet.' });
    return { slug: p.slug, version: p.version, title: p.title, content: p.content, publishedAt: p.publishedAt };
  }

  // ---- administrator ----
  async banners() { return (await this.content.banners()).map((b) => this.view(b)); }
  async saveBanner(by: string, d: BannerDto, file: Upload | undefined, id?: string) {
    const old = id ? await this.content.banner(id) : null;
    if (id && !old) throw this.missing();
    const startsAt = d.startsAt ?? old?.startsAt ?? new Date();
    const endsAt = d.endsAt === undefined ? (old?.endsAt ?? null) : d.endsAt;
    if (endsAt && endsAt <= startsAt) throw new BadRequestException({ code: 'DATES', message: 'The end must be after the start.' });
    const key = file || !old ? await this.storage.save('public', 'banners', file, 'image') : null;
    try {
      await this.tx.run(async () => {
        const b = await this.content.saveBanner({ ...(old && { id: old.id }), title: { ...d.title }, link: d.link ?? null, position: d.position ?? old?.position ?? 0, startsAt, endsAt, isActive: d.isActive ?? old?.isActive ?? true, ...(key && { imageKey: key }) });
        await this.audit.record(by, `banner.${id ? 'change' : 'add'}`, 'banner', b.id, d.title.en);
      });
    } catch (e) { await this.storage.remove('public', key); throw e; }
    if (key && old) await this.storage.remove('public', old.imageKey);
    return this.banners();
  }
  async removeBanner(by: string, id: string) {
    const old = await this.content.banner(id);
    if (!old) throw this.missing();
    await this.tx.run(async () => { await this.content.removeBanner(id); await this.audit.record(by, 'banner.remove', 'banner', id, old.title.en); });
    await this.storage.remove('public', old.imageKey);
    return this.banners();
  }
  /** All chosen products, also the ones that customers cannot see now. */
  async featured() {
    const ids = await this.content.featured();
    const facts = await this.catalog.facts(ids);
    return ids.map((id) => { const p = facts.find((x) => x.id === id)!; return { id, name: p.name, imageUrl: p.imageUrl, isLive: p.isLive }; });
  }
  async setFeatured(by: string, ids: string[]) {
    if ((await this.catalog.facts(ids)).filter((p) => p.isLive).length !== ids.length) throw new BadRequestException({ code: 'NOT_LIVE', message: 'Choose products that customers can see.' });
    await this.tx.run(async () => { await this.tx.lock('featured'); await this.content.setFeatured(ids); await this.audit.record(by, 'featured.change', 'home_page', 'featured', `${ids.length} products`); });
    return this.featured();
  }
  async pages() {
    const out = [];
    for (const slug of Object.values(PolicySlug)) { const p = await this.content.page(slug); out.push({ slug, version: p?.version ?? null, title: p?.title ?? null, publishedAt: p?.publishedAt ?? null }); }
    return out;
  }
  versions(slug: PolicySlug) { return this.content.versions(slug); }
  async publish(by: string, slug: PolicySlug, d: PolicyDto) {
    await this.tx.run(async () => {
      await this.tx.lock(`page:${slug}`);
      const version = ((await this.content.page(slug))?.version ?? 0) + 1;
      await this.content.addPage({ slug, version, title: { ...d.title }, content: { ...d.content }, publishedBy: by });
      await this.audit.record(by, 'page.publish', 'policy_page', slug, `Version ${version}`);
    });
    return this.page(slug);
  }
  private view(b: Banner) { return { id: b.id, title: b.title, imageUrl: this.storage.publicUrl(b.imageKey), link: b.link, position: b.position, startsAt: b.startsAt, endsAt: b.endsAt, isActive: b.isActive }; }
  private missing() { return new NotFoundException({ code: 'BANNER_NOT_FOUND', message: 'This banner does not exist.' }); }
}
