import { randomUUID } from 'node:crypto';
import { OrderClockService } from '../src/modules/orders/services/order-clock.service.js';
import { OrdersService } from '../src/modules/orders/services/orders.service.js';
import { putFile, type World } from './helpers.js';
import type { User } from './shop.js';

export const RATNAPURA = 7;
export const later = (days: number) => new Date(Date.now() + 5.5 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);

/** Quick ways to get paid and delivered orders. The payment company itself is tested in payments.e2e-spec.ts. */
export function paidKit(w: World) {
  const delivery = (u: User, x = {}) => u.call('put', '/seller/delivery').send({ own: { enabled: true, areas: [{ districtId: RATNAPURA, charge: 200, time: 'Next day' }] }, courier: { enabled: false, courierIds: [] }, pickup: { enabled: true }, ...x }).expect(200);
  const addressOf = async (u: User) => (await u.call('post', '/me/addresses').send({ label: 'Home', receiverName: 'Nimal Silva', phone: '0771234567', line: '12 Main Street', town: 'Kuruwita', districtId: RATNAPURA }).expect(201)).body[0].id as string;
  async function pay(orderId: string, fee = 0) {
    await w.db.query(`INSERT INTO payments (order_id, user_id, method, status, amount, gateway_ref, gateway_fee, paid_at) SELECT id, user_id, 'card', 'paid', total, $2, $3, now() FROM orders WHERE id = $1`, [orderId, randomUUID(), fee]);
    expect(await w.app.get(OrdersService).markPaid(orderId)).toBe('paid');
  }
  async function buy(u: User, address: string, items: [variantId: string, quantity: number][], x: { promoCode?: string; delivery?: { storeId: string; key: string }[]; fee?: number } = {}) {
    for (const [v, quantity] of items) await u.call('put', `/me/cart/items/${v}`).send({ quantity }).expect(204);
    const choice = { promoCode: x.promoCode, delivery: x.delivery };
    const q = (await u.call('post', '/me/cart/quote').send({ districtId: RATNAPURA, ...choice }).expect(200)).body;
    const o = (await u.call('post', '/me/orders').send({ requestKey: randomUUID(), version: q.version, paymentMethod: 'card', addressId: address, ...choice }).expect(201)).body;
    if (Number(o.total)) await pay(o.id, x.fee);
    return (await u.call('get', `/me/orders/${o.number}`).expect(200)).body;
  }
  async function deliver(u: User, parcelId: string, trackingNumber?: string) {
    const act = (what: string, body = {}) => u.call('post', `/seller/orders/${parcelId}/${what}`).send(body).expect(200);
    if ((await u.call('get', `/seller/orders/${parcelId}`)).body.status === 'placed') await act('accept');
    await act('send', { trackingNumber });
    await u.call('post', `/seller/orders/${parcelId}/delivered`).send({ fileKey: await putFile(u) }).expect(200);
  }
  const ago = (parcelId: string, hours: number) => w.db.query(`UPDATE suborders SET delivered_at = delivered_at - $2 * interval '1 hour', return_until = return_until - $2 * interval '1 hour' WHERE id = $1`, [parcelId, hours]);
  const clock = () => w.app.get(OrderClockService).run();
  const balance = async (u: User) => { const b = (await u.call('get', '/seller/balance').expect(200)).body; return [b.pending, b.available]; };
  const events = async (u: User) => (await u.call('get', '/me/notifications?size=100').expect(200)).body.items as { event: string; title: string; body: string }[];
  const code = async (r: any, status: number) => (await r.expect(status)).body.code as string;
  return { delivery, addressOf, pay, buy, deliver, ago, clock, balance, events, code };
}
