import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { CatalogService } from '../../products/services/catalog.service.js';
import { unitPrice } from '../../products/services/prices.js';
import { StoresService } from '../../stores/services/stores.service.js';
import type { OfferDto } from '../dtos/b2b.dto.js';
import type { WholesaleOffer } from '../models/b2b.models.js';
import { B2bRepository } from '../repository/b2b.repository.js';
import { checkLevels } from '../validators/offer-rules.js';
import { AccessService } from './access.service.js';

const MAX_OFFERS = 100;

/** Wholesale offers (B2B-16, B2B-17). */
@Injectable()
export class OffersService {
  constructor(private readonly b2b: B2bRepository, private readonly access: AccessService, private readonly catalog: CatalogService, private readonly stores: StoresService, private readonly tx: TransactionService) {}

  async mine(userId: string) { return this.view(await this.b2b.mine(await this.access.mine(userId))); }
  async forOthers(businessId: string) { return (await this.view(await this.b2b.offers(await this.b2b.visibleIds(businessId)))).map(({ isHidden: _h, ...o }) => o); }

  async save(userId: string, d: OfferDto, id?: string) {
    const businessId = await this.access.mineActive(userId);
    const storeId = await this.stores.idOf(businessId); // a business that only buys has no offers
    if (id) await this.need(businessId, id);
    if (d.productId) {
      const [p] = await this.catalog.facts([d.productId]);
      if (p?.storeId !== storeId || p.removed) throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'This is not one of your products.' });
      // With options of different prices, the wholesale price must be better than the cheapest one.
      checkLevels(d.tiers, (n) => Math.min(...p.ownPrices.map((own) => Number(unitPrice(p.priced, n, own)))));
    } else {
      if (!d.name || !d.unit) throw new BadRequestException({ code: 'NAME_NEEDED', message: 'Choose a product, or write a name and a unit.' });
      checkLevels(d.tiers);
    }
    await this.tx.run(async () => {
      await this.tx.lock(`offers:${businessId}`);
      const all = await this.b2b.mine(businessId);
      if (!id && all.length >= MAX_OFFERS) throw new ConflictException({ code: 'TOO_MANY_OFFERS', message: `You can have up to ${MAX_OFFERS} offers.` });
      if (d.productId && all.some((o) => o.productId === d.productId && o.id !== id)) throw new ConflictException({ code: 'OFFER_EXISTS', message: 'This product already has a wholesale offer. Change that one.' });
      await this.b2b.save({
        ...(id && { id }), businessId, productId: d.productId ?? null, name: d.productId ? null : d.name!, unit: d.productId ? null : d.unit!, productionDays: d.productionDays,
        monthlyCapacity: d.monthlyCapacity ?? null, customisation: d.customisation ?? null, isHidden: d.isHidden ?? false,
      }, d.tiers.map((t) => ({ minQty: t.minQty, unitPrice: t.unitPrice.toFixed(2) })));
    });
    return this.mine(userId);
  }
  /** Works without a plan too, because it only takes something away. */
  async remove(userId: string, id: string) {
    await this.need(await this.access.mine(userId), id);
    await this.b2b.update(id, { removedAt: new Date() });
  }
  /** For inquiries and quotations. Only offers of this business. */
  async names(businessId: string, ids: string[], onlyVisible: boolean) {
    const allowed = new Set(onlyVisible ? await this.b2b.visibleIds(businessId) : (await this.b2b.mine(businessId)).map((o) => o.id));
    if (ids.some((id) => !allowed.has(id))) throw this.missing();
    return new Map((await this.view(await this.b2b.offers(ids))).map((o) => [o.id, { name: o.name.en ?? Object.values(o.name)[0], unit: o.unit }]));
  }

  private async view(rows: WholesaleOffer[]) {
    if (!rows.length) return [];
    const tiers = await this.b2b.tiers(rows.map((r) => r.id));
    const products = await this.catalog.facts(rows.flatMap((r) => r.productId ?? []));
    return rows.map((o) => {
      const p = products.find((x) => x.id === o.productId);
      return {
        id: o.id, productId: o.productId, name: p?.name ?? { en: o.name! }, unit: p?.unit ?? o.unit!, productSlug: p?.slug ?? null, imageUrl: p?.imageUrl ?? null, minQty: tiers.find((t) => t.offerId === o.id)!.minQty,
        tiers: tiers.filter((t) => t.offerId === o.id).map(({ minQty, unitPrice }) => ({ minQty, unitPrice })), productionDays: o.productionDays, monthlyCapacity: o.monthlyCapacity, customisation: o.customisation, isHidden: o.isHidden,
      };
    });
  }
  private async need(businessId: string, id: string) { if ((await this.b2b.offer(id))?.businessId !== businessId) throw this.missing(); }
  private missing() { return new NotFoundException({ code: 'OFFER_NOT_FOUND', message: 'This wholesale offer does not exist.' }); }
}
