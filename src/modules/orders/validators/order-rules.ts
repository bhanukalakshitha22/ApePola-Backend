import { ConflictException } from '@nestjs/common';
import { cents } from '../../products/services/prices.js';
import { SuborderStatus as S } from '../enums/orders.enums.js';

const HOUR = 3_600_000;
export const HOURS_TO_ANSWER = 24;
export const PICKUP_DAYS = 5;
export const MAX_UNPAID_ORDERS = 5;

/** Section 4.2 of the requirements. Everything else is refused (ORD-05). */
const NEXT: Record<S, S[]> = {
  [S.AwaitingPayment]: [S.Placed, S.Cancelled], [S.Placed]: [S.Preparing, S.Cancelled], [S.Preparing]: [S.ReadyForPickup, S.OutForDelivery, S.Cancelled], [S.ReadyForPickup]: [S.Delivered, S.Cancelled],
  [S.OutForDelivery]: [S.Delivered, S.DeliveryFailed], [S.DeliveryFailed]: [S.OutForDelivery, S.Cancelled], [S.Delivered]: [S.Completed], [S.Completed]: [], [S.Cancelled]: [],
};
export const canMove = (from: S, to: S) => NEXT[from].includes(to);
export function checkMove(from: S, to: S) {
  if (!canMove(from, to)) throw new ConflictException({ code: 'STATUS', message: 'This is not possible with the current status.', status: from });
}

/** 30 minutes for card and LankaQR, 24 hours for a bank slip (4.3). */
export const payBefore = (method: string, now: Date) => new Date(now.getTime() + (method === 'bank' ? 24 * HOUR : HOUR / 2));
/** 7 days, or 24 hours when everything in the parcel is fresh food (D4). */
export const returnUntil = (items: { isFresh: boolean }[], now: Date) => new Date(now.getTime() + (items.every((i) => i.isFresh) ? 24 : 7 * 24) * HOUR);
export const later = (d: Date, hours: number) => new Date(d.getTime() + hours * HOUR);

type Money = { productsTotal: string; productsDiscount: string; deliveryCharge: string; deliveryDiscount: string };
/** What the customer paid for this parcel. A delivery that was already tried is not given back (DEL-08). */
export const refundOf = (s: Money, tried: boolean) => cents(s.productsTotal) - cents(s.productsDiscount) + (tried ? 0 : cents(s.deliveryCharge) - cents(s.deliveryDiscount));

/** After the seller accepted: only if the customer asked, after 2 failed deliveries, or after 5 days without pickup (DEL-08). */
export function checkSellerCancel(s: { status: S; cancelRequestedAt: Date | null }, d: { failedAttempts: number; readyAt: Date | null }, now = new Date()) {
  checkMove(s.status, S.Cancelled);
  if (s.cancelRequestedAt || s.status === S.Preparing) return;
  if (s.status === S.ReadyForPickup && now >= later(d.readyAt!, PICKUP_DAYS * 24)) return;
  if (s.status === S.DeliveryFailed && d.failedAttempts >= 2) return;
  throw new ConflictException({ code: 'TOO_EARLY', message: 'You can cancel after 2 failed deliveries, after 5 days without pickup, or when the customer asks.' });
}
/** ORD-10001-A, ORD-10001-B, and after Z comes AA. */
export const letter = (i: number): string => (i < 26 ? '' : letter(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
