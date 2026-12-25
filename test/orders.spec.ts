import { share } from '../src/modules/cart/services/quote.service.js';
import { messageText } from '../src/modules/notifications/services/message-texts.js';
import { NotificationEvent } from '../src/modules/notifications/enums/notification-event.enum.js';
import { SuborderStatus as S } from '../src/modules/orders/enums/orders.enums.js';
import { esc } from '../src/modules/orders/services/order-documents.service.js';
import { canMove, checkSellerCancel, letter, payBefore, refundOf, returnUntil } from '../src/modules/orders/validators/order-rules.js';

const now = new Date('2026-12-25T06:00:00Z');
const hours = (d: Date) => (d.getTime() - now.getTime()) / 3_600_000;

describe('Order rules', () => {
  it('allows only the status changes of section 4.2', () => {
    const ok = Object.values(S).flatMap((a) => Object.values(S).filter((b) => canMove(a, b)).map((b) => `${a}>${b}`));
    expect(ok.sort()).toEqual([
      'awaiting_payment>cancelled', 'awaiting_payment>placed', 'delivered>completed', 'delivery_failed>cancelled', 'delivery_failed>out_for_delivery', 'out_for_delivery>delivered', 'out_for_delivery>delivery_failed',
      'placed>cancelled', 'placed>preparing', 'preparing>cancelled', 'preparing>out_for_delivery', 'preparing>ready_for_pickup', 'ready_for_pickup>cancelled', 'ready_for_pickup>delivered',
    ]);
  });
  it('divides a discount to the last cent, and never more than the price', () => {
    expect(share(1000, [3333, 3333, 3334]).reduce((a, b) => a + b)).toBe(1000);
    expect(share(100, [])).toEqual([]);
    expect(share(0, [500, 500])).toEqual([0, 0]);
    for (let i = 0; i < 2000; i++) {
      const parts = Array.from({ length: 1 + (i % 7) }, () => 1 + Math.floor(Math.random() * (i % 3 ? 5 : 100_000)));
      const all = parts.reduce((a, b) => a + b);
      const off = Math.floor(Math.random() * (all + 1));
      const each = share(off, parts);
      expect(each.reduce((a, b) => a + b)).toBe(off);
      each.forEach((d, j) => { expect(d).toBeGreaterThanOrEqual(0); expect(d).toBeLessThanOrEqual(parts[j]); });
    }
  });
  it('knows the time limits (4.3, D4)', () => {
    expect([hours(payBefore('card', now)), hours(payBefore('lankaqr', now)), hours(payBefore('bank', now))]).toEqual([0.5, 0.5, 24]);
    expect(hours(returnUntil([{ isFresh: true }], now))).toBe(24);
    expect(hours(returnUntil([{ isFresh: true }, { isFresh: false }], now))).toBe(168);
  });
  it('gives back everything, except a delivery that was tried (DEL-08)', () => {
    const s = { productsTotal: '1000.00', productsDiscount: '100.00', deliveryCharge: '350.00', deliveryDiscount: '50.00' };
    expect([refundOf(s, false), refundOf(s, true)]).toEqual([120_000, 90_000]);
  });
  it('lets the seller cancel only when the rules allow it (DEL-08)', () => {
    const s = (status: S, asked = false) => ({ status, cancelRequestedAt: asked ? now : null });
    const d = (failedAttempts = 0, days = 0) => ({ failedAttempts, readyAt: new Date(now.getTime() - days * 86_400_000) });
    expect(() => checkSellerCancel(s(S.Preparing), d(), now)).not.toThrow();
    expect(() => checkSellerCancel(s(S.ReadyForPickup), d(0, 4.9), now)).toThrow();
    expect(() => checkSellerCancel(s(S.ReadyForPickup), d(0, 5), now)).not.toThrow();
    expect(() => checkSellerCancel(s(S.ReadyForPickup, true), d(), now)).not.toThrow();
    expect(() => checkSellerCancel(s(S.DeliveryFailed), d(1), now)).toThrow();
    expect(() => checkSellerCancel(s(S.DeliveryFailed), d(2), now)).not.toThrow();
    expect(() => checkSellerCancel(s(S.OutForDelivery, true), d(), now)).toThrow();
  });
  it('names the parcels', () => expect([0, 1, 25, 26, 27].map(letter)).toEqual(['A', 'B', 'Z', 'AA', 'AB']));
  it('makes text from people safe for a page', () => expect(esc(`<img src=x onerror="a('b')">&`)).not.toMatch(/[<>"']/));
  it('has every message in three languages, without empty places', () => {
    const data = new Proxy({} as Record<string, string>, { get: (_t, k) => (k === 'reason' ? 'NO_ANSWER' : 'X') });
    for (const e of Object.values(NotificationEvent)) for (const l of ['en', 'si', 'ta'] as const) {
      const { title, body } = messageText(e, l, data);
      expect(title + body).not.toMatch(/undefined|\\n/);
      if ([NotificationEvent.OrderCancelled, NotificationEvent.ParcelCancelled, NotificationEvent.SaleCancelled].includes(e)) expect(body).not.toContain('NO_ANSWER');
    }
  });
});
