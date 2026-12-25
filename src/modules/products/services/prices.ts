/** Money is compared in cents, never as decimals. */
export const cents = (v: string | number) => Math.round(Number(v) * 100);
export const money = (c: number) => (c / 100).toFixed(2);

export type Priced = { price: string | number; discountPrice?: string | number | null; tiersEnabled: boolean; tiers: { minQty: number; unitPrice: string | number }[] };

/** The normal price of one unit. An option's own price comes first, then the discount. */
export const basePrice = (p: Priced, own?: string | number | null) => money(cents(own ?? p.discountPrice ?? p.price));

/** The price of one unit. `quantity` is all options of this product together (PRD-11). */
export function unitPrice(p: Priced, quantity: number, own?: string | number | null) {
  const level = p.tiersEnabled ? [...p.tiers].sort((a, b) => a.minQty - b.minQty).findLast((t) => quantity >= t.minQty) : undefined;
  return level ? money(cents(level.unitPrice)) : basePrice(p, own);
}

/** The price levels a customer can really reach (PRD-12). */
export function priceLevels(p: Priced & { minQty: number }, mostToOrder: number) {
  const base = cents(basePrice(p));
  const levels = p.tiersEnabled ? p.tiers.filter((t) => t.minQty <= mostToOrder).sort((a, b) => a.minQty - b.minQty) : [];
  if (!levels.length) return [];
  return [{ minQty: p.minQty, unitPrice: money(base) }, ...levels].map((l) => ({ minQty: l.minQty, unitPrice: money(cents(l.unitPrice)), percentOff: Math.round(100 - (cents(l.unitPrice) / base) * 100) }));
}
