import { cents } from '../../products/services/prices.js';
import { ReturnReason as R } from '../enums/returns.enums.js';

const DAY = 86_400_000;
export const ANSWER_DAYS = 2;
/** After this many days without a step, support looks at it, so the money of a seller never waits for ever. */
export const QUIET_DAYS = 14;
/** A replacement counts as received when the customer says nothing. */
export const REPLACED_DAYS = 7;

/** 7 days for each product, or 24 hours for fresh food, also when both came in one parcel (D4). */
export const itemUntil = (deliveredAt: Date, isFresh: boolean) => new Date(deliveredAt.getTime() + (isFresh ? 1 : 7) * DAY);
export const needsPhoto = (reason: R, isFresh: boolean) => isFresh || reason === R.Damaged || reason === R.Quality;

type Parcel = { productsTotal: string; productsDiscount: string; deliveryCharge: string; deliveryDiscount: string; commission: string };
type Earlier = { amount: string; sellerProducts: string; withDelivery: boolean };
/**
 * All in cents. The customer gets back what they really paid. The seller gives back the same part of the full sale,
 * because ApePola paid the discount of a promo code (RET-03, RET-04, PRO-01).
 */
export function refundParts(p: Parcel, item: { unitPrice: string }, quantity: number, earlier: Earlier[], want: { amount?: number; withDelivery?: boolean }) {
  const [total, discount] = [cents(p.productsTotal), cents(p.productsDiscount)];
  const sum = (f: (e: Earlier) => number) => earlier.reduce((n, e) => n + f(e), 0);
  const gross = Math.min(cents(item.unitPrice) * quantity, total - sum((e) => cents(e.sellerProducts)));
  const most = Math.max(0, Math.min(gross - Math.round((discount * gross) / total), total - discount - sum((e) => cents(e.amount))));
  const amount = want.amount === undefined ? most : cents(want.amount);
  // The same delivery is never given back twice.
  const delivery = !!want.withDelivery && !earlier.some((e) => e.withDelivery);
  return {
    most, tooMuch: amount > most, isPartial: amount < most, amount, sellerProducts: most ? Math.round((gross * amount) / most) : gross,
    withDelivery: delivery, deliveryAmount: delivery ? cents(p.deliveryCharge) - cents(p.deliveryDiscount) : 0, sellerDelivery: delivery ? cents(p.deliveryCharge) : 0,
  };
}
/** The commission of these products. All parts together are exactly the commission. */
export function commissionPart(p: Parcel, sellerProducts: number, before: number) {
  const [total, all] = [cents(p.productsTotal), cents(p.commission)];
  return Math.round((all * (before + sellerProducts)) / total) - Math.round((all * before) / total);
}
