import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { StorageService } from '../../../services/storage/storage.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { ApplicationsService } from '../../sellers/services/applications.service.js';
import { StoresService } from '../../stores/services/stores.service.js';
import { TaxonomyService } from '../../taxonomy/services/taxonomy.service.js';
import type { ChangeFilterDto } from '../dtos/products.dto.js';
import { ChangeStatus, ProductStatus } from '../enums/products.enums.js';
import type { ProductChange, ProductTexts } from '../models/products.models.js';
import { ProductsRepository } from '../repository/products.repository.js';
import { checkFood } from '../validators/product-rules.js';
import { anyName, ProductsService } from './products.service.js';

/** New products, and edits of approved products, are checked here (PRD-07, PRD-18). Every decision is recorded (ADM-03). */
@Injectable()
export class ProductChecksService {
  constructor(
    private readonly products: ProductsRepository, private readonly own: ProductsService, private readonly stores: StoresService, private readonly sellers: ApplicationsService, private readonly taxonomy: TaxonomyService,
    private readonly notifications: NotificationsService, private readonly audit: AuditLogsService, private readonly storage: StorageService, private readonly tx: TransactionService,
  ) {}

  async list(f: ChangeFilterDto) {
    const rows = await this.products.checks(f);
    const items = rows.map(({ newValues, photoKey, total: _t, ...c }) => ({ ...c, name: anyName(newValues.texts), imageUrl: this.storage.publicUrl(photoKey) }));
    return { ...paged(items, Number(rows[0]?.total ?? 0), f), counts: await this.products.checkCounts() };
  }
  /** `asked` is what the seller sent. For an edit, `now` is what customers see today. */
  async one(id: string) {
    const c = await this.need(id);
    const [p] = await this.products.full([c.productId]);
    const images = await this.products.imagesById(p.id, c.newValues.images);
    const photo = (fileKey: string) => this.storage.publicUrl(fileKey);
    const [shop] = await this.stores.names([p.storeId]);
    return {
      id: c.id, kind: c.kind, status: c.status, reason: c.reason, sentAt: c.createdAt, reviewedAt: c.reviewedAt, shop: { name: shop.name, slug: shop.slug },
      asked: { texts: c.newValues.texts, categoryId: c.categoryId, category: await this.taxonomy.pathOf(c.categoryId), images: c.newValues.images.flatMap((x) => images.filter((i) => i.id === x).map((i) => photo(i.fileKey))) },
      now: c.kind === 'edit' ? { texts: p.texts, categoryId: p.categoryId, category: await this.taxonomy.pathOf(p.categoryId), images: p.images.map((i) => photo(i.fileKey)) } : null,
      product: { id: p.id, slug: p.slug, status: p.removedAt ? 'removed' : p.status, storeId: p.storeId, unit: p.unit, price: p.price, discountPrice: p.discountPrice, ingredients: p.ingredients, shelfLife: p.shelfLife, availability: p.availability.type, optionName: p.optionName, options: p.variants.map((v) => v.name).filter(Boolean) },
    };
  }

  async approve(by: string, id: string) {
    await this.decide(by, id, async (c, ownerId) => {
      const [p] = await this.own.lockedFull(c.productId);
      checkFood((await this.taxonomy.productCategory(c.categoryId)).needsFoodDetails, p);
      await this.products.setContent(p.id, { ...c.newValues, categoryId: c.categoryId });
      if (c.kind === 'new') await this.products.update(p.id, { status: ProductStatus.Live, statusReason: null, slug: p.slug ?? this.slug(c.newValues.texts, p.number), publishedAt: p.publishedAt ?? new Date() });
      await this.finish(by, c, ChangeStatus.Approved);
      await this.notifications.notify(ownerId, c.kind === 'new' ? E.ProductApproved : E.ProductEditApproved, { name: anyName(c.newValues.texts) });
    });
    return this.one(id);
  }
  async reject(by: string, id: string, reason: string) {
    await this.decide(by, id, async (c, ownerId) => {
      if (c.kind === 'new') await this.products.update(c.productId, { status: ProductStatus.Rejected, statusReason: reason });
      await this.finish(by, c, ChangeStatus.Rejected, reason);
      await this.notifications.notify(ownerId, c.kind === 'new' ? E.ProductRejected : E.ProductEditRejected, { name: anyName(c.newValues.texts), reason });
    });
    return this.one(id);
  }
  /** Takes an approved product away from customers. The seller corrects it and sends it again. */
  async takeDown(by: string, productId: string, reason: string) {
    await this.tx.run(async () => {
      const [p] = await this.own.lockedFull(productId);
      const ownerId = await this.ownerOf(p.storeId, by);
      if (p.status !== ProductStatus.Live && p.status !== ProductStatus.Hidden) throw new ConflictException({ code: 'WRONG_STATUS', message: 'This product is not live.' });
      const waiting = await this.products.waitingChange(p.id);
      if (waiting) await this.products.updateChange(waiting.id, { status: ChangeStatus.Withdrawn });
      await this.products.update(p.id, { status: ProductStatus.Rejected, statusReason: reason });
      await this.audit.record(by, 'product.take_down', 'product', p.id, reason);
      await this.notifications.notify(ownerId, E.ProductRejected, { name: anyName(p.texts), reason });
    });
  }

  private async decide(by: string, id: string, work: (c: ProductChange, ownerId: string) => Promise<void>) {
    const { productId } = await this.need(id);
    await this.tx.run(async () => {
      const [p] = await this.own.lockedFull(productId);
      const ownerId = await this.ownerOf(p.storeId, by);
      const c = await this.need(id);
      if (c.status !== ChangeStatus.Waiting) throw new ConflictException({ code: 'ALREADY_DECIDED', message: 'This was already checked, or the seller changed it. Open the list again.', status: c.status });
      await work(c, ownerId);
    });
  }
  private async finish(by: string, c: ProductChange, status: ChangeStatus.Approved | ChangeStatus.Rejected, reason?: string) {
    await this.products.updateChange(c.id, { status, reason: reason ?? null, reviewedBy: by, reviewedAt: new Date() });
    await this.audit.record(by, `product.${c.kind}.${status}`, 'product', c.productId, reason);
  }
  private async ownerOf(storeId: string, by: string) {
    const ownerId = await this.sellers.ownerOf(await this.stores.businessOf(storeId));
    if (ownerId === by) throw new ForbiddenException({ code: 'OWN_PRODUCT', message: 'Someone else must check your own product.' });
    return ownerId;
  }
  /** From the first approved name and the short ID. A name with only Sinhala or Tamil letters gives "product-1001" (PRD-19). */
  private slug(t: ProductTexts, number: number) {
    const latin = [t.en, t.si, t.ta].map((x) => (x?.name ?? '').toLowerCase().normalize('NFKD').replace(/[()'\p{M}]/gu, '').replace(/[^a-z0-9]+/g, '-').slice(0, 70).replace(/^-+|-+$/g, '')).find(Boolean);
    return `${latin ?? 'product'}-${number}`;
  }
  private async need(id: string) {
    const c = await this.products.change(id);
    if (!c) throw new NotFoundException({ code: 'NOT_FOUND', message: 'This does not exist.' });
    return c;
  }
}
