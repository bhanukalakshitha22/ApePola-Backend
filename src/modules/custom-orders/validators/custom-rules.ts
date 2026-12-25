import { colomboDay } from '../../products/services/availability.js';
import { cents, money } from '../../products/services/prices.js';
import { RequestStatus as S, ShownStatus } from '../enums/custom-orders.enums.js';

export const MAX_OPEN = 20;
export const inDays = (n: number, now = new Date()) => colomboDay(new Date(now.getTime() + n * 86_400_000));
export const isOver = (validUntil: string, now = new Date()) => validUntil < colomboDay(now);
/** Only a warning (CUS-02). */
export const isTooSoon = (neededBy: string, usualDays: number, now = new Date()) => neededBy < inDays(usualDays, now);

export type OrderState = 'open' | 'paid' | 'cancelled' | null;
/** An order that was not paid in time can be placed again until the offer ends. */
export function shownStatus(status: S, validUntil: string | null, order: OrderState, now = new Date()): S | ShownStatus {
  if (status === S.WaitingPayment && order === 'paid') return ShownStatus.OrderCreated;
  if (status === S.WaitingPayment && order === 'open') return status;
  if ((status === S.AwaitingCustomer || status === S.WaitingPayment) && isOver(validUntil!, now)) return ShownStatus.OfferExpired;
  return status;
}
export const isOpen = (s: S | ShownStatus) => [S.WaitingSeller, S.Question, S.AwaitingCustomer, S.WaitingPayment].includes(s as S);
/** The seller can send an offer, also a better one before the customer answers, or a new one after the old one ended. */
export const canOffer = (s: S | ShownStatus) => [S.WaitingSeller, S.Question, S.AwaitingCustomer, ShownStatus.OfferExpired].includes(s);
/** The customer can change the request until it is ordered or finished (CUS-05). */
export const canChange = (s: S | ShownStatus) => [S.WaitingSeller, S.Question, S.AwaitingCustomer, S.OfferRejected, ShownStatus.OfferExpired].includes(s);

export function offerTotals(o: { quantity: number; unitPrice: string | number; deliveryCharge: string | number }) {
  const products = cents(o.unitPrice) * o.quantity;
  return { productsTotal: money(products), deliveryTotal: money(cents(o.deliveryCharge)), total: money(products + cents(o.deliveryCharge)) };
}
