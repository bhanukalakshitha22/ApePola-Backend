import { randomUUID } from 'node:crypto';
import { OrderClockService } from '../src/modules/orders/services/order-clock.service.js';
import { OrdersService } from '../src/modules/orders/services/orders.service.js';
import { start, type World, putFile } from './helpers.js';
import { shopKit, type User } from './shop.js';

const RATNAPURA = 7;

describe('Cart, orders and delivery (CHK, ORD, DEL, PRO)', () => {
  let w: World, kit: Awaited<ReturnType<typeof shopKit>>, admin: User, nimal: User, craft: User, home: User, fast: string, hill: string;
  let craftStore: string, homeStore: string, near: number, far: number;
  let addressNear: string, addressFar: string;

  beforeAll(async () => {
    w = await start();
    kit = await shopKit(w);
    admin = kit.admin;
    const places = (await w.http().get('/api/places')).body;
    const mine = places.find((p: any) => p.districts.some((d: any) => d.id === RATNAPURA));
    near = mine.districts.find((d: any) => d.id !== RATNAPURA).id;
    far = places.find((p: any) => p.id !== mine.id).districts[0].id;
    const courier = async (x: object) => (await admin.call('post', '/admin/couriers').send(x).expect(201)).body.id as string;
    fast = await courier({ name: `Fast ${Date.now()}`, sameDistrictCharge: 350, sameProvinceCharge: 450, islandwideCharge: 550, islandwideTime: '2-3 days' });
    hill = await courier({ name: `Hill ${Date.now()}`, sameDistrictCharge: 280, sameProvinceCharge: 380, islandwideCharge: 100, provinceIds: [mine.id] });
    ({ seller: craft } = await kit.newSeller('Craft House'));
    ({ seller: home } = await kit.newSeller('Home Kitchen'));
    craftStore = (await craft.call('get', '/seller/store')).body.id;
    homeStore = (await home.call('get', '/seller/store')).body.id;
    const settings = { own: { enabled: true, freeAbove: 5000, areas: [{ districtId: RATNAPURA, charge: 200, time: 'Next day' }] }, courier: { enabled: true, courierIds: [fast, hill] }, pickup: { enabled: true } };
    await craft.call('put', '/seller/delivery').send(settings).expect(200);
    await home.call('put', '/seller/delivery').send({ ...settings, own: { enabled: false, areas: [] }, courier: { enabled: true, courierIds: [fast] } }).expect(200);
    nimal = await customer('Nimal Silva');
    const add = async (u: User, districtId: number) => (await u.call('post', '/me/addresses').send({ label: 'Home', receiverName: 'Nimal', phone: '0771234567', line: '12 Main Street', town: 'Town', districtId }).expect(201)).body.find((a: any) => a.districtId === districtId).id;
    addressNear = await add(nimal, RATNAPURA);
    addressFar = await add(nimal, far);
  }, 60_000);
  afterAll(() => w.app.close());
  beforeEach(async () => { await w.redis.flushdb(); await w.db.query(`DELETE FROM cart_items`); });

  const customer = (name: string) => w.user(name);
  const opt = (p: any, i = 0) => p.variants[i].id as string;
  const put = (u: User, variantId: string, quantity: number) => u.call('put', `/me/cart/items/${variantId}`).send({ quantity }).expect(204);
  const quote = async (u: User, x: object = {}) => (await u.call('post', '/me/cart/quote').send(x).expect(200)).body;
  const GIFT = { name: 'Sanduni', phone: '0777654321', line: '5 Lake Road', town: 'Town', districtId: RATNAPURA, message: 'Happy <b>birthday</b>', hidePrices: true };
  /** Reads the prices and places the order, as the website does. */
  async function order(u: User, x: any = {}, districtId = RATNAPURA) {
    const q = await quote(u, { districtId, promoCode: x.promoCode, delivery: x.delivery });
    const gift = u === nimal || x.gift ? {} : { gift: { ...GIFT, message: '', hidePrices: false } };
    return u.call('post', '/me/orders').send({ requestKey: randomUUID(), version: q.version, paymentMethod: 'card', ...(u === nimal && !x.gift ? { addressId: districtId === far ? addressFar : addressNear } : gift), ...x });
  }
  const pay = (id: string) => w.app.get(OrdersService).markPaid(id);
  const buy = async (u: User, x: any = {}, d = RATNAPURA) => { const o = (await order(u, x, d)); expect(o.status, JSON.stringify(o.body).slice(0, 400)).toBe(201); await pay(o.body.id); return (await u.call('get', `/me/orders/${o.body.number}`).expect(200)).body; };
  const stock = async (variantId: string) => (await w.db.query('SELECT stock, reserved FROM product_variants WHERE id = $1', [variantId]))[0];
  const clock = () => w.app.get(OrderClockService).run();
  const events = async (u: User) => (await u.call('get', '/me/notifications?size=100')).body.items.map((n: any) => n.event);
  const act = (u: User, id: string, what: string, body: object = {}) => u.call('post', `/seller/orders/${id}/${what}`).send(body);
  const pickup = (parcel: any) => parcel.deliveryOptions.find((o: any) => o.method === 'pickup').key;

  it('calculates delivery for each shop and address (CHK-02, CHK-05, DEL-02 to DEL-04)', async () => {
    const [a, b] = [await kit.live({ price: 1000 }, craft), await kit.live({ price: 500 }, home)];
    await put(nimal, opt(a), 2);
    await put(nimal, opt(b), 1);
    const none = (await nimal.call('get', '/me/cart').expect(200)).body;
    expect(none).toMatchObject({ canOrder: false, productsTotal: '2500.00', deliveryTotal: '0.00' });
    expect(none.parcels.map((p: any) => p.problem)).toEqual(['ADDRESS_NEEDED', 'ADDRESS_NEEDED']);
    const q = await quote(nimal, { districtId: RATNAPURA });
    expect(q).toMatchObject({ canOrder: true, productsTotal: '2500.00', deliveryTotal: '550.00', total: '3050.00' });
    const [p, h] = [craftStore, homeStore].map((id) => q.parcels.find((x: any) => x.store.id === id));
    expect(p.deliveryOptions.map((o: any) => [o.method, o.charge])).toEqual([['own', '200.00'], ['courier', expect.any(String)], ['courier', expect.any(String)], ['pickup', '0.00']]);
    expect([p.delivery.method, h.delivery.charge]).toEqual(['own', '350.00']);
    const same = await quote(nimal, { districtId: near });
    expect(same.parcels.find((x: any) => x.store.id === craftStore).delivery.charge).toBe('380.00');
    // The second courier does not leave its province, although it would be cheaper.
    expect((await quote(nimal, { districtId: far })).deliveryTotal).toBe('1100.00');
    await put(nimal, opt(a), 5);
    expect((await quote(nimal, { districtId: RATNAPURA })).parcels.find((x: any) => x.store.id === craftStore).delivery).toMatchObject({ charge: '0.00', normalCharge: '200.00' });
    await home.call('put', '/seller/delivery').send({ own: { enabled: true, areas: [{ districtId: RATNAPURA, charge: 1, time: 'x' }] }, courier: { enabled: false, courierIds: [] }, pickup: { enabled: true } }).expect(200);
    expect((await quote(nimal, { districtId: far })).parcels.find((x: any) => x.store.id === homeStore)).toMatchObject({ deliversHere: false, delivery: { method: 'pickup' } });
    await home.call('put', '/seller/delivery').send({ own: { enabled: false, areas: [] }, courier: { enabled: true, courierIds: [fast] }, pickup: { enabled: true } }).expect(200);
    await home.call('put', '/seller/delivery').send({ own: { enabled: false, areas: [] }, courier: { enabled: false, courierIds: [] }, pickup: { enabled: false } }).expect(422);
  });

  it('gives a visitor the same prices, and moves that cart into the account (CHK-01, PRD-11)', async () => {
    const p = await kit.live({ price: 1000, optionName: 'Size', variants: [{ name: 'S', stock: 50 }, { name: 'L', stock: 3 }], tiersEnabled: true, tiers: [{ minQty: 10, unitPrice: 900 }], maxQty: 20 }, craft);
    const items = [{ variantId: opt(p), quantity: 8 }, { variantId: opt(p, 1), quantity: 2 }];
    const visitor = (await w.http().post('/api/cart/quote').send({ items, districtId: RATNAPURA }).expect(200)).body;
    expect(visitor).toMatchObject({ productsTotal: '9000.00', saved: '1000.00', canOrder: true });
    await nimal.call('post', '/me/cart/merge').send({ items }).expect(204);
    // The products may come back in another order. The price version must stay the same.
    expect((await w.http().post('/api/cart/quote').send({ items: items.toReversed(), districtId: RATNAPURA })).body.version).toBe(visitor.version);
    await nimal.call('post', '/me/cart/merge').send({ items: [...items, { variantId: randomUUID(), quantity: 1 }] }).expect(204);
    expect((await quote(nimal, { districtId: RATNAPURA })).version).toBe(visitor.version);
    const problems = async (s: number, l: number) => (await w.http().post('/api/cart/quote').send({ items: [{ variantId: opt(p), quantity: s }, { variantId: opt(p, 1), quantity: l }] })).body.parcels[0].items.map((i: any) => i.problem);
    expect(await problems(1, 4)).toEqual([null, 'NOT_ENOUGH']);
    expect(await problems(19, 2)).toEqual(['ABOVE_MAXIMUM', 'ABOVE_MAXIMUM']);
    await nimal.call('put', `/me/cart/items/${randomUUID()}`).send({ quantity: 1 }).expect(404);
    await nimal.call('put', `/me/cart/items/${opt(p)}`).send({ quantity: 0 }).expect(400);
    await craft.call('post', `/seller/products/${p.id}/hide`).expect(200);
    expect((await quote(nimal, { districtId: RATNAPURA }))).toMatchObject({ canOrder: false, unavailable: [expect.any(String), expect.any(String)] });
  });

  it('makes one order with a parcel for each shop, and saves the prices (ORD-01, 4.1, 4.4, D17)', async () => {
    const [a, b] = [await kit.live({ price: 2500 }, craft), await kit.live({ price: 6000.55 }, home)];
    await put(nimal, opt(a), 2);
    await put(nimal, opt(b), 1);
    const placed = (await order(nimal)).body;
    expect(placed).toMatchObject({ number: expect.stringMatching(/^ORD-\d+$/), productsTotal: '11000.55', deliveryTotal: '350.00', total: '11350.55', payment: { method: 'card', status: 'waiting' } });
    expect(placed.parcels.map((p: any) => [p.number, p.status, p.code])).toEqual([[`${placed.number}-A`, 'awaiting_payment', null], [`${placed.number}-B`, 'awaiting_payment', null]]);
    expect(await stock(opt(a))).toEqual({ stock: 20, reserved: 2 });
    expect((await nimal.call('get', '/me/cart')).body.parcels).toEqual([]);
    expect((await craft.call('get', `/seller/orders?q=${placed.number}`)).body.total).toBe(0);
    expect((await nimal.call('get', `/me/orders/${placed.number}/invoice`).expect(409).expect('Content-Type', /json/)).body.code).toBe('NOT_PAID_YET');

    expect(await Promise.all([pay(placed.id), pay(placed.id), pay(placed.id)]).then((r) => r.sort())).toEqual(['already', 'already', 'paid']);
    expect(await stock(opt(a))).toEqual({ stock: 18, reserved: 0 });
    await craft.call('patch', `/seller/products/${a.id}`).send({ price: 9999 }).expect(200);
    const [mine] = (await craft.call('get', `/seller/orders?q=${placed.number}`)).body.items;
    // Exactly Rs. 5,000 is still 8%. Above it, 5% of everything.
    expect(mine).toMatchObject({ status: 'placed', productsTotal: '5000.00', commissionRate: '8.00', commission: '400.00', earnings: '4600.00', customer: { name: 'Nimal', phone: '94771234567' } });
    expect(JSON.stringify(mine)).not.toMatch(/"code"|Home Kitchen|11350/);
    const [other] = (await home.call('get', `/seller/orders?q=${placed.number}`)).body.items;
    expect(other).toMatchObject({ commissionRate: '5.00', commission: '300.03', earnings: '6050.52' });
    await craft.call('get', `/seller/orders/${other.id}`).expect(404);
    await (await customer('Other')).call('get', `/me/orders/${placed.number}`).expect(404);
    expect(await events(craft)).toContain('seller.new_order');
    expect(await events(nimal)).toEqual(expect.arrayContaining(['order.placed', 'order.paid']));
    const history = (await craft.call('get', `/seller/products/${a.id}/stock`)).body.items[0];
    expect(history).toMatchObject({ change: -2, stockAfter: 18, reason: `Order ${placed.number}-A` });
    const inv = await nimal.call('get', `/me/orders/${placed.number}/invoice?language=si`).expect(200);
    expect(inv.headers['content-type']).toContain('text/html');
    expect(inv.text).toContain('පන් කූඩය');
    expect(inv.text).toContain('11,350.55');
  });

  it('makes one order when the button is clicked many times (CHK-07)', async () => {
    const p = await kit.live({}, craft);
    await put(nimal, opt(p), 1);
    const q = await quote(nimal, { districtId: RATNAPURA });
    const body = { requestKey: randomUUID(), version: q.version, paymentMethod: 'card', addressId: addressNear };
    const all = await Promise.all(Array.from({ length: 5 }, () => nimal.call('post', '/me/orders').send(body)));
    expect(all.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    expect(new Set(all.map((r) => r.body.number)).size).toBe(1);
    expect(await stock(opt(p))).toMatchObject({ reserved: 1 });
    await nimal.call('post', `/me/orders/${all[0].body.number}/cancel`).expect(200);
  });

  it('never sells the last item twice (4.3)', async () => {
    const [a, b] = [await kit.live({ variants: [{ stock: 3 }] }, craft), await kit.live({ variants: [{ stock: 3 }] }, home)];
    const people = await Promise.all(Array.from({ length: 8 }, (_, i) => customer(`Buyer ${i}`)));
    // Half of them put the products in the other order.
    for (const [i, u] of people.entries()) for (const p of i % 2 ? [a, b] : [b, a]) await put(u, opt(p), 1);
    const res = await Promise.all(people.map((u) => order(u)));
    expect(res.map((r) => r.status).sort()).toEqual([201, 201, 201, 409, 409, 409, 409, 409]);
    expect(res.find((r) => r.status === 409)!.body.code).toBe('CART_CHANGED');
    expect([await stock(opt(a)), await stock(opt(b))]).toEqual([{ stock: 3, reserved: 3 }, { stock: 3, reserved: 3 }]);
    expect((await w.http().get(`/api/products/${a.slug}`)).body.availability).toMatchObject({ soldOut: true });
    expect((await craft.call('put', `/seller/products/${a.id}/stock/${opt(a)}`).send({ stock: 2, reason: 'Broken' }).expect(409)).body).toMatchObject({ code: 'STOCK_RESERVED', reserved: 3 });
    // Payment, cancellation, and changes by the seller at the same moment.
    const [x, y, z] = res.flatMap((r, i) => (r.status === 201 ? [{ u: people[i], o: r.body }] : []));
    const mixed = await Promise.all([pay(x.o.id), pay(y.o.id), z.u.call('post', `/me/orders/${z.o.number}/cancel`), ...[a, b].map((p, i) => [craft, home][i].call('patch', `/seller/products/${p.id}`).send({ price: 1600 }))]);
    expect(mixed.map((r: any) => r.status ?? r)).toEqual(['paid', 'paid', 200, 200, 200]);
    expect([await stock(opt(a)), await stock(opt(b))]).toEqual([{ stock: 1, reserved: 0 }, { stock: 1, reserved: 0 }]);
    expect(await pay(z.o.id)).toBe('late');
  });

  it('asks again when a price, the stock or the delivery changed (CHK-04)', async () => {
    const p = await kit.live({ price: 1000 }, craft);
    await put(nimal, opt(p), 1);
    const q = await quote(nimal, { districtId: RATNAPURA });
    const send = (x = {}) => nimal.call('post', '/me/orders').send({ requestKey: randomUUID(), version: q.version, paymentMethod: 'card', addressId: addressNear, ...x });
    await craft.call('patch', `/seller/products/${p.id}`).send({ price: 1100 }).expect(200);
    const r = (await send().expect(409)).body;
    expect(r).toMatchObject({ code: 'CART_CHANGED', quote: { total: '1300.00' } });
    expect((await send({ version: r.quote.version, addressId: addressFar }).expect(409)).body.quote.deliveryTotal).toBe('550.00');
    expect((await send({ version: r.quote.version, addressId: undefined }).expect(400)).body.code).toBe('ADDRESS_NEEDED');
    await send({ version: r.quote.version, addressId: randomUUID() }).expect(404);
    await send({ version: r.quote.version, delivery: [{ storeId: craftStore, key: `courier:${randomUUID()}` }] }).expect(409);
    await craft.call('patch', '/seller/store').send({ isClosed: true }).expect(200);
    expect((await send({ version: r.quote.version }).expect(409)).body.quote.parcels[0].items[0].problem).toBe('SHOP_CLOSED');
    await craft.call('patch', '/seller/store').send({ isClosed: false }).expect(200);
    await send({ version: r.quote.version, paymentMethod: 'cash' }).expect(400);
    await send({ version: r.quote.version }).expect(201);
    await put(craft, opt(p), 1);
    expect((await order(craft)).body.code).toBe('OWN_SHOP');
  });

  it('releases the stock when the time to pay is over (4.3)', async () => {
    const p = await kit.live({ variants: [{ stock: 5 }] }, craft);
    const u = await customer('Slow');
    await put(u, opt(p), 2);
    const card = (await order(u)).body;
    await put(u, opt(p), 1);
    const bank = (await order(u, { paymentMethod: 'bank' })).body;
    const minutes = (o: any) => Math.round((Date.parse(o.payment.payBefore) - Date.parse(o.createdAt)) / 60_000);
    expect([minutes(card), minutes(bank)]).toEqual([30, 1440]);
    await clock();
    expect(await stock(opt(p))).toEqual({ stock: 5, reserved: 3 });
    await w.db.query(`UPDATE orders SET pay_before = now() - interval '1 second' WHERE id = $1`, [card.id]);
    await Promise.all([clock(), clock()]);
    expect(await stock(opt(p))).toEqual({ stock: 5, reserved: 1 });
    expect((await u.call('get', `/me/orders/${card.number}`)).body).toMatchObject({ payment: { status: 'cancelled' }, parcels: [{ status: 'cancelled', refundDue: null, history: [{}, { reason: 'NOT_PAID' }] }] });
    expect(await pay(card.id)).toBe('late');
    for (let i = 0; i < 2; i++) { await put(u, opt(p), 1); await order(u); }
    await w.db.query(`UPDATE product_variants SET stock = 50 WHERE id = $1`, [opt(p)]);
    for (let i = 0; i < 2; i++) { await put(u, opt(p), 1); expect((await order(u)).status).toBe(201); }
    await put(u, opt(p), 1);
    expect((await order(u)).body.code).toBe('TOO_MANY_UNPAID');
  });

  it('delivers with a courier, with failed tries and proof (4.2, DEL-05, DEL-07, DEL-08)', async () => {
    const p = await kit.live({ price: 1000 }, home);
    await put(nimal, opt(p), 1);
    const o = await buy(nimal);
    const { id, code } = o.parcels[0];
    expect(code).toMatch(/^\d{4}$/);
    await act(home, id, 'send', { trackingNumber: 'X1' }).expect(409);
    await act(craft, id, 'accept').expect(404);
    expect((await act(home, id, 'accept').expect(200)).body.status).toBe('preparing');
    await act(home, id, 'accept').expect(409);
    await act(home, id, 'ready').expect(409);
    expect((await act(home, id, 'send').expect(400)).body.code).toBe('TRACKING_MISSING');
    await act(home, id, 'send', { trackingNumber: 'IEX123' }).expect(200);
    expect((await nimal.call('get', `/me/orders/${o.number}`)).body.parcels[0]).toMatchObject({ status: 'out_for_delivery', cancel: null, delivery: { trackingNumber: 'IEX123' } });
    await act(home, id, 'failed', { reason: 'Nobody home' }).expect(200);
    await act(home, id, 'cancel', { reason: 'x' }).expect(409);
    await act(home, id, 'send', { trackingNumber: 'IEX124' }).expect(200);
    await act(home, id, 'delivered').expect(400);
    await act(home, id, 'delivered', { code, receivedBy: 'Nimal' }).expect(400);
    const done = (await act(home, id, 'delivered', { fileKey: await putFile(home) }).expect(200)).body;
    expect(done).toMatchObject({ status: 'delivered', delivery: { proof: 'photo', failedAttempts: 1 } });
    expect(Math.round((Date.parse(done.returnUntil) - Date.parse(done.deliveredAt)) / 3_600_000)).toBe(168);
    const { url } = (await nimal.call('get', `/me/orders/${o.number}/parcels/${id}/proof`).expect(200)).body;
    expect((await fetch(url)).status).toBe(200);
    expect((await fetch(url.split('?')[0])).status).not.toBe(200);
    await clock();
    expect((await home.call('get', `/seller/orders/${id}`)).body.status).toBe('delivered');
    await w.db.query(`UPDATE suborders SET return_until = now() - interval '2 seconds' WHERE id = $1`, [id]);
    await clock();
    expect((await home.call('get', `/seller/orders/${id}`)).body).toMatchObject({ status: 'completed', history: { length: 8 } });
  });

  it('gives the goods only for the right pickup code, and stops guessing (DEL-06)', async () => {
    const p = await kit.live({ categoryId: kit.cat.fruits ?? kit.cat.baskets }, craft);
    await put(nimal, opt(p), 1);
    const key = pickup((await quote(nimal)).parcels[0]);
    const o = await buy(nimal, { addressId: undefined, delivery: [{ storeId: craftStore, key }] });
    expect(o).toMatchObject({ deliveryTotal: '0.00', receiver: { name: 'Nimal Silva', line: null } });
    const { id, code } = o.parcels[0];
    await act(craft, id, 'accept').expect(200);
    await act(craft, id, 'send').expect(409);
    await act(craft, id, 'ready').expect(200);
    await act(craft, id, 'cancel', { reason: 'x' }).expect(409);
    expect((await act(craft, id, 'delivered', { receivedBy: 'Nimal' }).expect(400)).body.code).toBe('CODE_NEEDED');
    const wrong = code === '1111' ? '2222' : '1111';
    for (let i = 0; i < 5; i++) await act(craft, id, 'delivered', { code: wrong }).expect(400);
    await act(craft, id, 'delivered', { code }).expect(429);
    await w.redis.flushdb();
    await act(craft, id, 'delivered', { code }).expect(200);
    await act(craft, id, 'delivered', { code }).expect(409);
  });

  it('cancels only one part, and gives the right money back (ORD-02 to ORD-04, DEL-08)', async () => {
    const [a, b] = [await kit.live({ price: 1000 }, craft), await kit.live({ price: 2000 }, home)];
    const both = async () => { await put(nimal, opt(a), 1); await put(nimal, opt(b), 1); const o = await buy(nimal); const of = (s: string) => o.parcels.find((x: any) => x.store.id === s); return { o, c: of(craftStore), h: of(homeStore), path: (p: any) => `/me/orders/${o.number}/parcels/${p.id}/cancel`, now: async (p: any) => (await nimal.call('get', `/me/orders/${o.number}`)).body.parcels.find((x: any) => x.id === p.id) }; };
    const one = await both();
    await act(craft, one.c.id, 'reject').expect(400);
    await act(craft, one.c.id, 'reject', { reason: 'Broken loom' }).expect(200);
    expect(await one.now(one.c)).toMatchObject({ status: 'cancelled', refundDue: '1200.00' });
    expect(await one.now(one.h)).toMatchObject({ status: 'placed', cancel: 'now' });
    expect(await stock(opt(a))).toEqual({ stock: 20, reserved: 0 });
    await nimal.call('post', one.path(one.h)).send({ reason: 'Changed my mind' }).expect(200);
    expect(await one.now(one.h)).toMatchObject({ status: 'cancelled', refundDue: '2350.00' });

    const two = await both();
    await act(craft, two.c.id, 'accept').expect(200);
    await nimal.call('post', two.path(two.c)).send({ reason: 'Too late for me' }).expect(200);
    expect(await two.now(two.c)).toMatchObject({ status: 'preparing', cancel: null, cancelRequest: { reason: 'Too late for me' } });
    await act(craft, two.c.id, 'refuse-cancel', { reason: 'Already made' }).expect(200);
    expect(await two.now(two.c)).toMatchObject({ status: 'preparing', cancel: 'ask', cancelRequest: null });
    await act(craft, two.c.id, 'send').expect(200);
    await nimal.call('post', two.path(two.c)).send({ reason: 'x' }).expect(409);
    await act(craft, two.c.id, 'failed', { reason: 'Nobody' }).expect(200);
    await act(craft, two.c.id, 'send').expect(200);
    await act(craft, two.c.id, 'failed', { reason: 'Nobody' }).expect(200);
    await act(craft, two.c.id, 'cancel', { reason: 'Nobody home twice' }).expect(200);
    expect((await two.now(two.c)).refundDue).toBe('1000.00');
    await w.db.query(`UPDATE suborders SET placed_at = now() - interval '24 hours 2 seconds' WHERE id = $1`, [two.h.id]);
    await clock();
    expect(await two.now(two.h)).toMatchObject({ status: 'cancelled', refundDue: '2350.00', history: [{}, {}, { reason: 'NO_ANSWER' }] });
    expect(await stock(opt(b))).toEqual({ stock: 20, reserved: 0 });
    expect((await w.db.query('SELECT sold_count FROM products WHERE id = $1', [b.id]))[0].sold_count).toBe(0);
    await act(home, two.h.id, 'accept').expect(409);
    // Accept and cancel at the same moment: exactly one wins, or the customer only asks.
    const three = await both();
    const [x, y] = await Promise.all([act(craft, three.c.id, 'accept'), nimal.call('post', three.path(three.c)).send({ reason: 'x' })]);
    const end = await three.now(three.c);
    expect([[409, 200, 'cancelled'], [200, 200, 'preparing']]).toContainEqual([x.status, y.status, end.status]);
  });

  it('sends a gift to someone else without prices (CHK-08 to CHK-10)', async () => {
    const p = await kit.live({ price: 1234 }, craft);
    await put(nimal, opt(p), 1);
    const o = await buy(nimal, { gift: GIFT });
    const { id } = o.parcels[0];
    expect((await craft.call('get', `/seller/orders/${id}`)).body).toMatchObject({ customer: { name: 'Sanduni', phone: '94777654321', line: '5 Lake Road' }, gift: { buyerName: 'Nimal Silva', hidePrices: true } });
    const slip = (await craft.call('get', `/seller/orders/${id}/packing-slip`).expect(200)).text;
    expect(slip).toContain('Sanduni');
    expect(slip).not.toMatch(/1,234|Rs\.|<b>birthday/);
    await home.call('get', `/seller/orders/${id}/packing-slip`).expect(404);
    expect((await nimal.call('get', '/me/addresses')).body).toHaveLength(2);
    await put(nimal, opt(p), 1);
    expect((await order(nimal, { gift: GIFT, addressId: addressNear })).body.code).toBe('ONE_ADDRESS');
    expect((await order(nimal, { gift: { ...GIFT, message: 'x'.repeat(201) } })).status).toBe(400);
  });

  it('uses promo codes that ApePola pays, up to their limits (PRO-01, PRO-02)', async () => {
    const day = 86_400_000;
    const add = (x: object) => admin.call('post', '/admin/promo-codes').send({ code: 'X', type: 'percent', value: 10, startsAt: new Date(Date.now() - day), endsAt: new Date(Date.now() + day), ...x });
    await add({ code: 'local10', perUserLimit: 1 }).expect(201);
    await add({ code: 'BIG', type: 'fixed', value: 100000, usageLimit: 1 }).expect(201);
    await add({ code: 'FREESHIP', type: 'free_delivery', value: 0, minOrder: 1500 }).expect(201);
    await add({ code: 'OLD', endsAt: new Date(Date.now() - 1000) }).expect(201);
    await add({ code: 'BAD', value: 101 }).expect(400);
    await craft.call('get', '/admin/promo-codes').expect(403);
    const [a, b] = [await kit.live({ price: 333.33 }, craft), await kit.live({ price: 1000 }, home)];
    await put(nimal, opt(a), 1);
    expect((await quote(nimal, { districtId: RATNAPURA, promoCode: 'OLD' })).promo.problem).toBe('PROMO_ENDED');
    expect((await quote(nimal, { districtId: RATNAPURA, promoCode: 'freeship' }))).toMatchObject({ discount: '0.00', promo: { problem: 'PROMO_MIN_ORDER', minOrder: '1500.00' } });
    await put(nimal, opt(b), 2);
    expect((await quote(nimal, { districtId: RATNAPURA, promoCode: 'FREESHIP' }))).toMatchObject({ deliveryTotal: '550.00', discount: '550.00', total: '2333.33' });
    const o = await buy(nimal, { promoCode: 'local10' });
    expect(o).toMatchObject({ discount: '233.33', total: '2650.00' });
    expect(o.parcels.reduce((n: number, p: any) => n + Number(p.productsDiscount), 0)).toBeCloseTo(233.33, 5);
    // The seller earns the same as without the code (4.4).
    expect((await home.call('get', `/seller/orders?q=${o.number}`)).body.items[0]).toMatchObject({ commission: '160.00', earnings: '2190.00' });
    await put(nimal, opt(a), 1);
    expect((await quote(nimal, { districtId: RATNAPURA, promoCode: 'LOCAL10' })).promo.problem).toBe('PROMO_ALREADY_USED');
    for (const p of o.parcels) await nimal.call('post', `/me/orders/${o.number}/parcels/${p.id}/cancel`).send({ reason: 'x' }).expect(200);
    expect((await quote(nimal, { districtId: RATNAPURA, promoCode: 'LOCAL10' })).promo.problem).toBeNull();
    // A code for one use, tried by two people at once. With free pickup nothing is left to pay.
    const other = await customer('Second');
    await put(other, opt(a), 1);
    const key = pickup((await quote(other)).parcels[0]);
    const x = { promoCode: 'BIG', delivery: [{ storeId: craftStore, key }] };
    const both = await Promise.all([nimal, other].map((u) => order(u, x)));
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(both.find((r) => r.status === 201)!.body).toMatchObject({ total: '0.00', payment: { status: 'paid' }, parcels: [{ status: 'placed' }] });
  });

  it('manages pickup places and couriers, and shows orders to staff only (DEL-01, DEL-04, ADM)', async () => {
    const place = { name: 'Town shop', address: 'Main Street', districtId: RATNAPURA };
    const list = (await craft.call('post', '/seller/pickup-locations').send(place).expect(201)).body;
    expect(list).toHaveLength(2);
    await home.call('put', `/seller/pickup-locations/${list[1].id}`).send(place).expect(404);
    await craft.call('delete', `/seller/pickup-locations/${list[1].id}`).expect(204);
    expect((await craft.call('delete', `/seller/pickup-locations/${list[0].id}`).expect(409)).body.code).toBe('LAST_PLACE');
    await nimal.call('get', '/seller/delivery').expect(404);
    const here = (await craft.call('get', `/seller/delivery/options?districtId=${RATNAPURA}`).expect(200)).body;
    expect(here[0]).toMatchObject({ method: 'own', charge: '200.00', time: 'Next day' });
    expect(here.map((o: any) => o.method)).toEqual(expect.arrayContaining(['courier', 'pickup']));
    await craft.call('get', '/seller/delivery/options').expect(400);
    // Many at once never go above 10.
    const many = await Promise.all(Array.from({ length: 12 }, () => craft.call('post', '/seller/pickup-locations').send(place)));
    expect(many.filter((r) => r.status === 201)).toHaveLength(9);
    for (const p of (await craft.call('get', '/seller/store')).body.pickupLocations.slice(1)) await craft.call('delete', `/seller/pickup-locations/${p.id}`).expect(204);
    await nimal.call('get', '/admin/orders').expect(403);
    await nimal.call('post', '/admin/couriers').send({ name: 'x' }).expect(403);
    expect((await admin.call('post', '/admin/couriers').send({ name: 'No charges' }).expect(400)).body.code).toBe('CHARGE_NEEDED');
    const spare = { name: `Spare ${Date.now()}`, islandwideCharge: 500 };
    const { id: spareId } = (await admin.call('post', '/admin/couriers').send(spare).expect(201)).body;
    await admin.call('put', `/admin/couriers/${spareId}`).send({ ...spare, isActive: false }).expect(200);
    expect((await admin.call('put', `/admin/couriers/${spareId}`).send(spare).expect(200)).body.isActive).toBe(false);
    const couriers = (await admin.call('get', '/admin/couriers').expect(200)).body;
    expect(couriers.find((c: any) => c.id === spareId).shops).toBe(0);
    expect(couriers.find((c: any) => c.id === fast).shops).toBeGreaterThan(0);
    const all = (await admin.call('get', '/admin/orders?size=5').expect(200)).body;
    expect(all.items[0].buyer).toHaveProperty('name');
    expect(JSON.stringify(all)).not.toContain('"code":');
    await admin.call('get', `/admin/orders/${all.items[0].number}`).expect(200);
    const find = async (q: string) => (await admin.call('get', `/admin/orders?size=100&${q}`).expect(200)).body;
    const first = all.items[0];
    expect((await find(`q=${first.number.toLowerCase()}-A`)).items.map((o: any) => o.number)).toEqual([first.number]);
    for (const q of [first.buyer.email, first.buyer.name, `+${first.receiver.phone}`]) expect((await find(`q=${encodeURIComponent(q)}`)).items.map((o: any) => o.number)).toContain(first.number);
    expect((await find('q=nobody-has-this')).total).toBe(0);
    const [every, paid, unpaid, cancelled] = [await find(''), await find('show=paid'), await find('show=unpaid'), await find('show=cancelled')];
    expect(paid.total + unpaid.total + cancelled.total).toBe(every.total);
    expect(paid.items.every((o: any) => o.payment.status === 'paid')).toBe(true);
    expect(cancelled.items.every((o: any) => o.parcels.every((p: any) => p.status === 'cancelled'))).toBe(true);
    await w.http().get('/api/me/orders').expect(401);
    expect((await nimal.call('get', '/me/orders?size=2').expect(200)).body.items).toHaveLength(2);
    // The numbers in the database always fit together.
    const [{ bad }] = await w.db.query(`SELECT count(*)::int AS bad FROM product_variants v WHERE reserved <> (SELECT coalesce(sum(i.quantity), 0) FROM order_items i JOIN suborders s ON s.id = i.suborder_id WHERE i.variant_id = v.id AND i.holds_stock AND s.status = 'awaiting_payment')`);
    expect(bad).toBe(0);
    const [{ wrong }] = await w.db.query(`SELECT count(*)::int AS wrong FROM orders o WHERE total <> (SELECT sum(products_total - products_discount + delivery_charge - delivery_discount) FROM suborders s WHERE s.order_id = o.id)`);
    expect(wrong).toBe(0);
  });
});
