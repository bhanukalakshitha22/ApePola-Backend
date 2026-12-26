import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { type DeliveryOption, DeliveryService } from '../../delivery/services/delivery.service.js';
import { DeliveryMethod } from '../../delivery/enums/delivery-method.enum.js';
import { GeoService } from '../../geo/services/geo.service.js';
import { type Buyable, CatalogService } from '../../products/services/catalog.service.js';
import { cents, money, priceLevels, unitPrice } from '../../products/services/prices.js';
import { PromoType } from '../../promotions/enums/promo-type.enum.js';
import { PromotionsService } from '../../promotions/services/promotions.service.js';
import type { QuoteDto } from '../dtos/cart.dto.js';

export type Line = { variantId: string; quantity: number };
export type ItemProblem = 'SHOP_CLOSED' | 'OFF_SEASON' | 'SOLD_OUT' | 'NOT_ENOUGH' | 'BELOW_MINIMUM' | 'ABOVE_MAXIMUM';
export type ParcelProblem = 'ADDRESS_NEEDED' | 'NO_DELIVERY' | 'CHOOSE_DELIVERY';
export type Quote = Awaited<ReturnType<QuoteService['quote']>>;

/** Divides a discount in the same way as the prices, to the last cent. No part gets more than its own price. */
export function share(discount: number, parts: number[]) {
  const all = parts.reduce((a, b) => a + b, 0);
  let sum = 0;
  return parts.map((p) => {
    const before = all && Math.round((discount * sum) / all);
    sum += p;
    return all && Math.round((discount * sum) / all) - before;
  });
}

/** All prices of a cart. The cart page, the checkout and the order use this one calculation (CHK-03, CHK-04). */
@Injectable()
export class QuoteService {
  constructor(private readonly catalog: CatalogService, private readonly delivery: DeliveryService, private readonly promotions: PromotionsService, private readonly geo: GeoService) {}

  async quote(userId: string | null, lines: Line[], dto: QuoteDto) {
    const districtId = dto.districtId ?? null;
    if (districtId) await this.geo.checkDistrict(districtId);
    const found = await this.catalog.buyable(lines.map((l) => l.variantId));
    const known = lines.flatMap((l) => { const b = found.find((x) => x.variantId === l.variantId); return b ? [{ ...l, b }] : []; });
    const ofProduct = (id: string) => known.reduce((n, l) => n + (l.b.productId === id ? l.quantity : 0), 0);

    const shops = [...new Map(known.map((l) => [l.b.store.id, l.b.store])).values()].map((store) => {
      const items = known.filter((l) => l.b.store.id === store.id).map(({ b, quantity }) => {
        const together = ofProduct(b.productId);
        const unit = cents(unitPrice(b.priced, together, b.ownPrice));
        const most = b.free === null ? b.maxQty : Math.min(b.maxQty, Math.max(b.free, 0));
        const next = priceLevels({ ...b.priced, minQty: b.minQty }, most).find((l) => l.minQty > together);
        return {
          variantId: b.variantId, productId: b.productId, slug: b.slug, name: b.name, optionName: b.optionName, imageUrl: b.imageUrl, unit: b.unit, isFresh: b.isFresh, holdsStock: b.free !== null,
          quantity, minQty: b.minQty, maxQty: most,
          normalPrice: money(cents(b.ownPrice ?? b.priced.price)), unitPrice: money(unit), lineTotal: money(unit * quantity),
          /** The next quantity price, and how many more units reach it (PRD-12). */
          nextLevel: next ? { ...next, more: next.minQty - together } : null,
          readyDate: b.readyDate, problem: this.problem(b, quantity, together),
        };
      });
      const ready = items.map((i) => i.readyDate);
      return { store, items, products: items.reduce((n, i) => n + cents(i.lineTotal), 0), readyDate: ready.includes(null) ? null : (ready.sort().at(-1) as string) };
    });
    const options = await this.delivery.options(shops.map((s) => ({ id: s.store.id, districtId: s.store.districtId, productsTotal: s.products / 100 })), districtId);

    const products = shops.reduce((n, s) => n + s.products, 0);
    const code = dto.promoCode ? await this.promotions.check(dto.promoCode, products / 100, userId) : null;
    const promo = code?.promo ?? null;
    const off = promo?.type === PromoType.Percent ? Math.round((products * cents(promo.value)) / 10_000) : promo?.type === PromoType.Fixed ? Math.min(cents(promo.value), products) : 0;
    const offEach = share(off, shops.map((s) => s.products));

    const parcels = shops.map(({ store, items, products, readyDate }, i) => {
      const deliveryOptions = options.get(store.id)!;
      const { chosen, problem } = this.choose(deliveryOptions, dto.delivery?.find((d) => d.storeId === store.id)?.key, districtId);
      const charge = chosen?.charge ?? '0.00';
      const deliveryDiscount = promo?.type === PromoType.FreeDelivery ? charge : '0.00';
      return {
        // CHK-05: without home delivery to this district, the website can say so and offer pickup.
        store: { id: store.id, slug: store.slug, name: store.name, districtId: store.districtId }, items, readyDate, deliveryOptions, deliversHere: deliveryOptions.some((o) => o.method !== DeliveryMethod.Pickup), delivery: chosen, problem: problem as ParcelProblem | null,
        productsTotal: money(products), productsDiscount: money(offEach[i]), deliveryCharge: charge, deliveryDiscount,
      };
    });
    const sum = (f: (p: (typeof parcels)[number]) => string) => parcels.reduce((n, p) => n + cents(f(p)), 0);
    const [deliveryTotal, discount] = [sum((p) => p.deliveryCharge), off + sum((p) => p.deliveryDiscount)];
    const unavailable = lines.filter((l) => !known.some((k) => k.variantId === l.variantId)).map((l) => l.variantId);
    const quote = {
      parcels, unavailable, productsTotal: money(products), deliveryTotal: money(deliveryTotal), discount: money(discount), total: money(products + deliveryTotal - discount),
      saved: money(parcels.flatMap((p) => p.items).reduce((n, i) => n + cents(i.normalPrice) * i.quantity - cents(i.lineTotal), 0)),
      promo: code && { code: dto.promoCode!, id: promo?.id ?? null, type: promo?.type ?? null, problem: code.problem, minOrder: code.minOrder },
      canOrder: parcels.length > 0 && !unavailable.length && parcels.every((p) => !p.problem && p.items.every((i) => !i.problem)),
    };
    // The website sends this back with the order. If it is not the same any more, the customer must look again (CHK-04).
    // Sorted, because the order of the products does not matter. It can change when a visitor logs in.
    const sorted = (rows: unknown[]) => rows.map((r) => JSON.stringify(r)).sort();
    const seen = [quote.total, quote.discount, ...sorted(parcels.map((p) => [p.store.id, p.delivery?.key, p.deliveryCharge, p.readyDate, ...sorted(p.items.map((i) => [i.variantId, i.quantity, i.unitPrice]))]))];
    return { ...quote, version: createHash('sha256').update(JSON.stringify(seen)).digest('base64url').slice(0, 22) };
  }

  private problem(b: Buyable, quantity: number, together: number): ItemProblem | null {
    if (b.store.isClosed) return 'SHOP_CLOSED';
    if (b.offSeason) return 'OFF_SEASON';
    if (b.free !== null && b.free <= 0) return 'SOLD_OUT';
    if (b.free !== null && quantity > b.free) return 'NOT_ENOUGH';
    if (together < b.minQty) return 'BELOW_MINIMUM';
    if (together > b.maxQty) return 'ABOVE_MAXIMUM';
    return null;
  }
  private choose(options: DeliveryOption[], key: string | undefined, districtId: number | null): { chosen: DeliveryOption | null; problem: ParcelProblem | null } {
    const chosen = options.find((o) => o.key === key) ?? null;
    if (chosen) return { chosen, problem: null };
    if (!districtId) return { chosen: null, problem: 'ADDRESS_NEEDED' };
    if (!options.length) return { chosen: null, problem: 'NO_DELIVERY' };
    if (key) return { chosen: null, problem: 'CHOOSE_DELIVERY' };
    const home = options.filter((o) => o.method !== DeliveryMethod.Pickup).sort((a, b) => cents(a.charge) - cents(b.charge));
    return { chosen: home[0] ?? options[0], problem: null };
  }
}
