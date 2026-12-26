import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import type { PolicyDto } from '../dtos/policies.dto.js';
import { PolicySlug } from '../enums/policies.enums.js';
import { PoliciesRepository } from '../repository/policies.repository.js';

/** Terms, privacy and the other texts of ApePola (ADM-01). */
@Injectable()
export class PoliciesService {
  constructor(private readonly policies: PoliciesRepository, private readonly audit: AuditLogsService, private readonly tx: TransactionService) {}

  /** The pages that people can read now, without the long text. */
  async written() { return (await this.policies.newest()).map(({ slug, title, content, publishedAt }) => ({ slug, title, languages: Object.entries(content).filter(([, text]) => text).map(([l]) => l), publishedAt })); }
  async page(slug: PolicySlug) {
    const p = await this.policies.page(slug);
    if (!p) throw new NotFoundException({ code: 'PAGE_NOT_FOUND', message: 'This page is not written yet.' });
    return { slug: p.slug, version: p.version, title: p.title, content: p.content, publishedAt: p.publishedAt };
  }
  /** The version that is on the website now, or nothing. */
  async version(slug: PolicySlug) { return (await this.policies.page(slug))?.version ?? null; }

  async pages() {
    const newest = await this.policies.newest();
    return Object.values(PolicySlug).map((slug) => { const p = newest.find((x) => x.slug === slug); return { slug, version: p?.version ?? null, title: p?.title ?? null, publishedAt: p?.publishedAt ?? null }; });
  }
  versions(slug: PolicySlug) { return this.policies.versions(slug); }
  async publish(by: string, slug: PolicySlug, d: PolicyDto) {
    await this.tx.run(async () => {
      await this.tx.lock(`page:${slug}`);
      const now = (await this.version(slug)) ?? 0;
      if (d.version !== undefined && d.version !== now) throw new ConflictException({ code: 'PAGE_CHANGED', message: 'A colleague published a newer text. Open it again before you change it.' });
      await this.policies.add({ slug, version: now + 1, title: { ...d.title }, content: { ...d.content }, publishedBy: by });
      await this.audit.record(by, 'page.publish', 'policy_page', slug, `Version ${now + 1}`);
    });
    return this.page(slug);
  }
}
