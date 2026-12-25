import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { type PageDto, paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AccessService } from '../../b2b/services/access.service.js';
import { MessageKind } from '../../chat/enums/chat.enums.js';
import { ChatService } from '../../chat/services/chat.service.js';
import { DeliveryService } from '../../delivery/services/delivery.service.js';
import { GeoService } from '../../geo/services/geo.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { colomboDay } from '../../products/services/availability.js';
import { TaxonomyService } from '../../taxonomy/services/taxonomy.service.js';
import type { RequirementDto } from '../dtos/requirements.dto.js';
import type { BuyingRequirement } from '../models/requirements.models.js';
import type { SupplierRow } from '../pipelines/matching.pipeline.js';
import { RequirementsRepository } from '../repository/requirements.repository.js';
import { match, type Match, type Supplier } from '../validators/match-rules.js';
import { RequirementQueueService } from './requirement-queue.service.js';

export const MAX_OPEN = 10;
const MAX_DAYS = 180;

/** Buying requirements and the suppliers who fit (B2B-18 to B2B-24). */
@Injectable()
export class RequirementsService {
  private readonly log = new Logger(RequirementsService.name);
  constructor(
    private readonly requirements: RequirementsRepository, private readonly queue: RequirementQueueService, private readonly access: AccessService, private readonly chat: ChatService, private readonly delivery: DeliveryService,
    private readonly geo: GeoService, private readonly taxonomy: TaxonomyService, private readonly notifications: NotificationsService, private readonly tx: TransactionService,
  ) {}

  // ---- the buyer ----
  async publish(userId: string, d: RequirementDto) {
    const businessId = await this.access.mineActive(userId);
    await this.taxonomy.checkMainCategories([d.categoryId]);
    await this.geo.checkDistrict(d.districtId);
    const today = colomboDay(new Date());
    if (d.closesOn < today || d.closesOn > colomboDay(new Date(Date.now() + MAX_DAYS * 86_400_000))) throw new BadRequestException({ code: 'CLOSING_DATE', message: `Choose a closing date in the next ${MAX_DAYS} days.` });
    const id = await this.tx.run(async () => {
      await this.tx.lock(`requirements:${businessId}`);
      if ((await this.requirements.countOpen(businessId)) >= MAX_OPEN) throw new ConflictException({ code: 'TOO_MANY_OPEN', message: `You can have ${MAX_OPEN} open requirements. Close one first.` });
      const id = await this.requirements.add({ businessId, categoryId: d.categoryId, districtId: d.districtId, item: d.item, quantity: String(d.quantity), unit: d.unit, frequency: d.frequency, targetPrice: d.targetPrice?.toFixed(2) ?? null, details: d.details ?? null, closesOn: d.closesOn });
      await this.tx.afterCommit(() => this.queue.look());
      return id;
    });
    return this.forBuyer([(await this.requirements.one(id))!]).then((r) => r[0]);
  }
  async mine(userId: string, p: PageDto) {
    const [rows, total] = await this.requirements.mine(await this.access.mine(userId), (p.page - 1) * p.size, p.size);
    return paged(await this.forBuyer(rows), total, p);
  }
  /** Chats that already started continue. */
  async close(userId: string, id: string) {
    const r = await this.requirements.one(id);
    if (r?.businessId !== (await this.access.mine(userId))) throw this.missing();
    if (!r.closedAt) await this.requirements.update(id, { closedAt: new Date() });
    return (await this.forBuyer([(await this.requirements.one(id))!]))[0];
  }
  /** Also for a supplier who already has a chat about it, even after it closed. */
  async one(userId: string, id: string) {
    const me = await this.access.mine(userId);
    const r = await this.requirements.one(id);
    if (r?.businessId === me) return (await this.forBuyer([r]))[0];
    if (!r || !(await this.requirements.matchOf(id, me))?.conversationId) return this.opportunity(userId, id);
    return { ...this.view(r), buyer: (await this.access.cards([r.businessId])).get(r.businessId) };
  }

  // ---- the supplier ----
  /** Good matches first, then the newest. */
  async opportunities(userId: string, p: PageDto) {
    const all = await this.fitting(await this.access.mineActive(userId));
    const page = all.slice((p.page - 1) * p.size, p.page * p.size);
    const cards = await this.access.cards(page.map((x) => x.r.businessId));
    return paged(page.map((x) => ({ ...this.view(x.r), buyer: cards.get(x.r.businessId), match: x.match, conversationId: x.conversationId })), all.length, p);
  }
  private async opportunity(userId: string, id: string) {
    const x = (await this.fitting(await this.access.mineActive(userId))).find((o) => o.r.id === id);
    if (!x) throw this.missing();
    return { ...this.view(x.r), buyer: (await this.access.cards([x.r.businessId])).get(x.r.businessId), match: x.match, conversationId: x.conversationId };
  }
  /** The chat opens with the requirement at the top (B2B-22). The second click opens the same chat. */
  async startChat(userId: string, id: string, text?: string) {
    const me = await this.access.mineActive(userId);
    const old = (await this.requirements.matchOf(id, me))?.conversationId;
    if (old) return { conversationId: old };
    await this.opportunity(userId, id);
    return this.tx.run(async () => {
      const r = (await this.requirements.locked(id))!;
      const again = (await this.requirements.matchOf(id, me))?.conversationId;
      if (again) return { conversationId: again };
      if (!(await this.requirements.isOpen(id))) throw this.missing();
      const c = await this.chat.open(r.businessId, me, `${r.item} (${r.number})`, id);
      await this.requirements.saveMatch({ requirementId: id, businessId: me, conversationId: c.id, notInterestedAt: null });
      await this.chat.post(userId, me, c.id, MessageKind.Requirement, { refId: id });
      if (text) await this.chat.post(userId, me, c.id, MessageKind.Text, { text });
      return { conversationId: c.id };
    });
  }
  async notInterested(userId: string, id: string) {
    const me = await this.access.mineActive(userId);
    if (!(await this.requirements.one(id))) throw this.missing();
    await this.requirements.saveMatch({ requirementId: id, businessId: me, notInterestedAt: new Date() });
  }

  // ---- the worker ----
  /** Tells every good match about new requirements (B2B-20). */
  async matchNew() {
    for (const id of await this.requirements.notMatched()) await this.tx.run(() => this.tellSuppliers(id)).catch((e) => this.log.error(`Requirement ${id}`, e instanceof Error ? e.stack : String(e)));
  }
  private async tellSuppliers(id: string) {
    const r = (await this.requirements.locked(id))!;
    if (r.matchedAt) return;
    await this.requirements.update(id, { matchedAt: new Date() });
    if (!(await this.requirements.isOpen(id))) return;
    const buyer = (await this.access.cards([r.businessId])).get(r.businessId)!;
    const [category, district] = [await this.taxonomy.nameOf(r.categoryId), await this.geo.nameOf(r.districtId)];
    const data = {
      item: r.item, quantity: String(Number(r.quantity)), unit: r.unit, frequency: r.frequency, type: buyer.type, verified: buyer.badge === 'none' ? '' : 'yes',
      categoryEn: category.en, categorySi: category.si, categoryTa: category.ta, districtEn: district.en, districtSi: district.si, districtTa: district.ta,
    };
    for (const s of await this.suppliers(await this.requirements.suppliers([r.categoryId], { buyerId: r.businessId }))) {
      if (!match(r, s)?.good) continue;
      await this.requirements.saveMatch({ requirementId: id, businessId: s.id, notifiedAt: new Date() });
      await this.notifications.notify(await this.access.ownerOf(s.id), E.Opportunity, data);
    }
  }

  private async fitting(me: string) {
    const row = (await this.requirements.suppliers(await this.categoriesOf(me), { onlyId: me }))[0];
    if (!row) return [];
    const [supplier] = await this.suppliers([row]);
    const rows = await this.requirements.openFor(me, supplier.categoryIds);
    const known = await this.requirements.matchesFor(me, rows.map((r) => r.id));
    return rows.flatMap((r) => { const m = match(r, supplier); return m ? [{ r, match: m, conversationId: known.find((k) => k.requirementId === r.id)?.conversationId ?? null }] : []; })
      .sort((a, b) => Number(b.match.good) - Number(a.match.good) || +b.r.createdAt - +a.r.createdAt);
  }
  private async categoriesOf(id: string) { return (await this.access.cards([id])).get(id)!.categoryIds; }
  private async suppliers(rows: SupplierRow[]): Promise<(Supplier & { id: string })[]> {
    const reach = await this.delivery.reach(rows.map((r) => ({ id: r.storeId, districtId: r.districtId })));
    return rows.map((r) => ({ id: r.id, categoryIds: r.categoryIds, districtId: r.districtId, reach: reach.get(r.storeId)!, products: r.products ?? [], offers: r.offers ?? [] }));
  }
  private async forBuyer(rows: BuyingRequirement[]) {
    const matches = rows.length ? await this.requirements.matchesOf(rows.map((r) => r.id)) : [];
    const cards = await this.access.cards(matches.flatMap((m) => (m.conversationId ? [m.businessId] : [])));
    return rows.map((r) => {
      const own = matches.filter((m) => m.requirementId === r.id);
      return { ...this.view(r), suppliersTold: r.matchedAt ? own.filter((m) => m.notifiedAt).length : null, chats: own.filter((m) => m.conversationId).map((m) => ({ conversationId: m.conversationId, business: cards.get(m.businessId) })) };
    });
  }
  private view(r: BuyingRequirement) {
    const status = r.closedAt ? 'closed' : r.closesOn < colomboDay(new Date()) ? 'expired' : 'open';
    return { id: r.id, number: r.number, item: r.item, categoryId: r.categoryId, quantity: Number(r.quantity), unit: r.unit, frequency: r.frequency, districtId: r.districtId, targetPrice: r.targetPrice, details: r.details, closesOn: r.closesOn, status, createdAt: r.createdAt } as const;
  }
  private missing() { return new NotFoundException({ code: 'REQUIREMENT_NOT_FOUND', message: 'This buying requirement is not open for you.' }); }
}
export type { Match };
