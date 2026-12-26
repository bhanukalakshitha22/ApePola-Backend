import { putFile, start, withFile, type World } from './helpers.js';
import { later, paidKit, RATNAPURA } from './paid.js';
import { shopKit, type User } from './shop.js';

describe('Custom orders, home page and settings (CUS, PRO-03, ADM-01)', () => {
  let w: World, kit: Awaited<ReturnType<typeof shopKit>>, k: ReturnType<typeof paidKit>, admin: User, nimal: User, saman: User, craft: User, farm: User, craftStore: any, address: string, bag: any, plain: any;

  beforeAll(async () => {
    w = await start();
    kit = await shopKit(w); k = paidKit(w); admin = kit.admin;
    ({ seller: craft } = await kit.newSeller('Craft House')); ({ seller: farm } = await kit.newSeller('Green Farm'));
    await k.delivery(craft); await k.delivery(farm);
    craftStore = (await craft.call('get', '/seller/store')).body;
    bag = await kit.live({ price: 900, variants: [{ stock: 5 }], tiersEnabled: false }, craft);
    plain = await kit.live({ price: 500, variants: [{ stock: 50 }] }, farm);
    nimal = await w.user('Nimal Silva'); saman = await w.user('Saman');
    address = await k.addressOf(nimal);
    await craft.call('put', `/seller/products/${bag.id}/custom-order`).send({ isEnabled: true, minQty: 20, options: ['Colour', 'Printed name'], usualDays: 10 }).expect(200);
  }, 60_000);
  afterAll(() => w.app.close());
  beforeEach(async () => { await w.redis.flushdb(); });

  const code = (r: any, status: number) => k.code(r, status);
  const wish = (x = {}) => ({ productId: bag.id, quantity: 100, options: ['Printed name'], requirements: 'Names for a wedding', neededBy: later(30), addressId: address, ...x });
  const send = (x = {}, u = nimal) => u.call('post', '/me/custom-requests').send(wish(x));
  const request = async (x = {}) => (await send(x).expect(201)).body;
  const offerOf = (x = {}) => ({ name: 'Wedding bags', quantity: 100, unitPrice: 750, customization: 'Printed names', preparationDays: 10, deliveryMethod: 'own', deliveryCharge: 1000, validUntil: later(7), ...x });
  const shop = (id: string, what: string, body: object = {}, u = craft) => u.call('post', `/seller/custom-requests/${id}/${what}`).send(body);
  const me = (id: string, what: string, body: object = {}, u = nimal) => u.call('post', `/me/custom-requests/${id}/${what}`).send(body);
  const see = async (id: string) => (await nimal.call('get', `/me/custom-requests/${id}`).expect(200)).body;
  async function offered(x = {}) { const r = await request(); await shop(r.id, 'offer', offerOf(x)).expect(200); return r; }
  const endOffer = (id: string) => w.db.query(`UPDATE custom_offers SET valid_until = (now() AT TIME ZONE 'Asia/Colombo')::date - 1 WHERE request_id = $1 AND status IN ('open','accepted')`, [id]);

  it('has settings for each product (CUS-01)', async () => {
    const see = async (slug: string) => (await w.http().get(`/api/products/${slug}/custom-order`).expect(200)).body;
    expect(await see(bag.slug)).toEqual({ isEnabled: true, minQty: 20, options: ['Colour', 'Printed name'], usualDays: 10 });
    expect(await see(plain.slug)).toEqual({ isEnabled: false });
    await farm.call('put', `/seller/products/${bag.id}/custom-order`).send({ isEnabled: true, minQty: 1, options: [], usualDays: 1 }).expect(404);
    expect(await code(send({ productId: plain.id }), 404)).toBe('NOT_POSSIBLE');
  });
  it('takes a request with files, and only warns about an early date (CUS-02)', async () => {
    expect(await code(send({ quantity: 19 }), 422)).toBe('QUANTITY');
    expect(await code(send({ options: ['Gold'] }), 400)).toBe('OPTIONS');
    expect(await code(send({ neededBy: later(-1) }), 422)).toBe('DATE');
    expect(await code(send({ addressId: address }, saman), 404)).toBe('ADDRESS_NOT_FOUND');
    expect(await code(send({}, craft), 403)).toBe('OWN_SHOP');
    const r = (await send({ neededBy: later(3), files: [{ key: await putFile(nimal), name: 'colour.png' }] }).expect(201)).body;
    expect(r).toMatchObject({ status: 'waiting_seller', tooSoon: true, options: ['Printed name'], files: [{ name: 'colour.png' }], to: { line: '12 Main Street' } });
    const s = (await craft.call('get', `/seller/custom-requests/${r.id}`).expect(200)).body;
    expect(JSON.stringify(s)).not.toMatch(/Main Street|94771234567/);
    expect(s).toMatchObject({ to: { town: 'Kuruwita', district: { en: 'Ratnapura' } }, customer: { name: 'Nimal Silva' } });
    await craft.call('get', `/seller/custom-requests/${r.id}/files/${r.files[0].id}`).expect(200);
    for (const u of [saman, farm]) for (const p of ['', `/files/${r.files[0].id}`]) await u.call('get', `/me/custom-requests/${r.id}${p}`).expect(404);
    expect(await k.events(craft)).toContainEqual(expect.objectContaining({ event: 'custom.update', title: `Custom order request ${r.number}` }));
  });
  it('asks one question at a time, and can reject with a reason (CUS-03)', async () => {
    const r = await request();
    await shop(r.id, 'question', { text: 'x' }, farm).expect(404);
    await shop(r.id, 'question', { text: 'Which colour?' }).expect(200);
    expect(await code(shop(r.id, 'question', { text: 'And the size?' }), 409)).toBe('STATUS');
    expect((await see(r.id)).status).toBe('question');
    await me(r.id, 'answer', { text: 'Green' }).expect(200);
    await me(r.id, 'answer', { text: 'Blue' }).expect(409);
    await shop(r.id, 'reject', {}).expect(400);
    await shop(r.id, 'reject', { reason: 'Not enough time' }).expect(200);
    const done = await see(r.id);
    expect([done.status, done.history.map((h: any) => `${h.by}:${h.step}`)]).toEqual(['rejected', ['customer:sent', 'seller:question', 'customer:answer', 'seller:rejected']]);
    await shop(r.id, 'offer', offerOf()).expect(409);
  });
  it('shows the commission before the offer goes out (CUS-04, CUS-08)', async () => {
    const r = await request();
    // Rs. 75,000 at 5% is Rs. 3,750: the example of the requirements.
    expect((await shop(r.id, 'offer/preview', offerOf()).expect(200)).body).toEqual({ productsTotal: '75000.00', deliveryTotal: '1000.00', total: '76000.00', commissionRate: '5.00', commission: '3750.00', earnings: '72250.00' });
    expect((await see(r.id)).offer).toBeNull();
    for (const x of [{ validUntil: later(-1) }, { deliveryMethod: 'courier' }, { deliveryMethod: 'pickup', deliveryCharge: 0, pickupLocationId: r.id }, { quantity: 100_000, unitPrice: 1000 }]) await shop(r.id, 'offer', offerOf(x)).expect(422);
    await shop(r.id, 'offer', offerOf(), farm).expect(404);
    const s = (await shop(r.id, 'offer', offerOf()).expect(200)).body;
    expect(s).toMatchObject({ status: 'awaiting_customer', offer: { earnings: '72250.00' } });
    const c = await see(r.id);
    expect(c.offer).toMatchObject({ total: '76000.00', delivery: { method: 'own', charge: '1000.00' } });
    expect(c.offer.commission).toBeUndefined();
  });
  it('becomes an order with the agreed prices, and the rest of the cart stays (CUS-06, CUS-07, CUS-10)', async () => {
    await nimal.call('put', `/me/cart/items/${plain.variants[0].id}`).send({ quantity: 2 }).expect(204);
    const r = await offered();
    expect(await code(me(r.id, 'checkout', { paymentMethod: 'card' }), 409)).toBe('STATUS');
    await me(r.id, 'accept', {}, saman).expect(404);
    await me(r.id, 'accept').expect(200);
    await shop(r.id, 'offer', offerOf({ unitPrice: 9000 })).expect(409); // the price cannot change any more
    const all = await Promise.all([1, 2, 3].map(() => me(r.id, 'checkout', { paymentMethod: 'card' })));
    expect(new Set(all.map((x) => x.body.orderNumber)).size).toBe(1);
    expect(all.map((x) => x.status)).toEqual([200, 200, 200]);
    const number = all[0].body.orderNumber;
    const o = (await nimal.call('get', `/me/orders/${number}`).expect(200)).body;
    expect(o).toMatchObject({ total: '76000.00', receiver: { line: '12 Main Street', districtId: RATNAPURA }, parcels: [{ status: 'awaiting_payment', isCustom: true, items: [{ name: { en: 'Wedding bags' }, quantity: 100, unitPrice: '750.00' }] }] });
    expect((await see(r.id)).status).toBe('waiting_payment');
    expect(await code(me(r.id, 'cancel'), 409)).toBe('ORDER_OPEN');
    expect((await craft.call('get', '/seller/orders')).body.total).toBe(0);
    await k.pay(o.id, 2000);
    const paid = (await nimal.call('get', `/me/orders/${number}`)).body.parcels[0];
    expect([paid.status, paid.readyBy, paid.cancel]).toEqual(['preparing', later(10), 'ask']);
    expect((await see(r.id))).toMatchObject({ status: 'order_created', orderNumber: number });
    expect((await k.events(craft)).map((e) => e.event)).toContain('seller.custom_paid');
    // The 5 bags in the shop are still there, and so is the cart.
    expect((await w.db.query('SELECT stock, reserved FROM product_variants WHERE id = $1', [bag.variants[0].id]))[0]).toEqual({ stock: 5, reserved: 0 });
    expect((await w.db.query('SELECT count(*)::int AS n FROM cart_items WHERE user_id = $1', [nimal.id]))[0].n).toBe(1);
    await k.deliver(craft, paid.id);
    expect((await k.balance(craft))[0]).toBe('70250.00'); // 75,000 + 1,000 - 3,750 - fee 2,000
    await me(r.id, 'checkout', { paymentMethod: 'card' }).expect(200);
    expect((await w.db.query('SELECT count(*)::int AS n FROM orders WHERE user_id = $1', [nimal.id]))[0].n).toBe(1);
  });
  it('says whose turn it is', async () => {
    const buyer = await w.user('Kamala'); const addressId = await k.addressOf(buyer);
    const turn = async (u: User, side: string, id: string) => {
      const get = async (x: string) => (await u.call('get', `/${side}/custom-requests?waitingFor=${x}&size=100`).expect(200)).body;
      const lists = Object.fromEntries(await Promise.all(['seller', 'customer', 'nobody'].map(async (x) => [x, await get(x)])));
      for (const [x, l] of Object.entries<any>(lists)) expect(l.total).toBe(l.counts[x]);
      return Object.entries<any>(lists).filter(([, l]) => l.items.some((r: any) => r.id === id)).map(([x]) => x).join();
    };
    const both = async (id: string, who: string) => expect([await turn(buyer, 'me', id), await turn(craft, 'seller', id)]).toEqual([who, who]);
    const { id } = (await send({ addressId }, buyer).expect(201)).body;
    await both(id, 'seller');
    await shop(id, 'question', { text: 'Which colour?' }).expect(200); await both(id, 'customer');
    await me(id, 'answer', { text: 'Green' }, buyer).expect(200); await both(id, 'seller');
    await shop(id, 'offer', offerOf()).expect(200); await both(id, 'customer');
    await endOffer(id); await both(id, 'nobody');
    await shop(id, 'offer', offerOf()).expect(200);
    await me(id, 'accept', {}, buyer).expect(200); await both(id, 'customer');
    const first = (await me(id, 'checkout', { paymentMethod: 'bank' }, buyer).expect(200)).body.orderNumber;
    await endOffer(id); await both(id, 'customer'); // the order is still open
    await buyer.call('post', `/me/orders/${first}/cancel`).expect(200); await both(id, 'nobody');
    expect((await buyer.call('get', `/me/custom-requests/${id}`)).body).toMatchObject({ status: 'offer_expired', orderNumber: null });
    await shop(id, 'offer', offerOf()).expect(200); await me(id, 'accept', {}, buyer).expect(200);
    const second = (await me(id, 'checkout', { paymentMethod: 'card' }, buyer).expect(200)).body.orderNumber;
    await k.pay((await buyer.call('get', `/me/orders/${second}`)).body.id, 100); await both(id, 'nobody');
  });
  it('ends an offer on its last day, and takes a new one (CUS-05)', async () => {
    const r = await offered();
    await endOffer(r.id);
    expect((await see(r.id)).status).toBe('offer_expired');
    expect(await code(me(r.id, 'accept'), 409)).toBe('OFFER_EXPIRED');
    await shop(r.id, 'offer', offerOf({ unitPrice: 700 })).expect(200);
    await me(r.id, 'accept').expect(200);
    await endOffer(r.id); // accepted, but not ordered in time
    expect(await code(me(r.id, 'checkout', { paymentMethod: 'card' }), 409)).toBe('OFFER_EXPIRED');
  });
  it('can be ordered again when it was not paid in time', async () => {
    const r = await offered();
    await me(r.id, 'accept').expect(200);
    const first = (await me(r.id, 'checkout', { paymentMethod: 'card' }).expect(200)).body.orderNumber;
    await w.db.query(`UPDATE orders SET pay_before = now() - interval '2 seconds' WHERE number = $1`, [first]);
    await k.clock();
    expect((await see(r.id)).status).toBe('waiting_payment');
    const second = (await me(r.id, 'checkout', { paymentMethod: 'bank' }).expect(200)).body.orderNumber;
    expect(second).not.toBe(first);
    await nimal.call('post', `/me/orders/${second}/cancel`).expect(200);
    await me(r.id, 'cancel').expect(200);
    expect((await see(r.id)).status).toBe('cancelled');
  });
  it('cancels the offer when the customer changes the request (CUS-05)', async () => {
    const r = await offered();
    const { productId: _p, ...change } = wish({ quantity: 50, requirements: 'Fewer bags' });
    const changed = (await nimal.call('put', `/me/custom-requests/${r.id}`).send(change).expect(200)).body;
    expect(changed).toMatchObject({ status: 'waiting_seller', quantity: 50, offer: null, tooSoon: false });
    await me(r.id, 'accept').expect(409);
    await shop(r.id, 'offer', offerOf({ quantity: 50 })).expect(200);
    await me(r.id, 'reject', { reason: 'Too expensive' }).expect(200);
    expect((await see(r.id)).status).toBe('offer_rejected');
    expect((await k.events(craft)).some((e) => e.body.includes('Too expensive'))).toBe(true);
  });

  it('manages banners and featured products (PRO-03)', async () => {
    const title = { en: 'New year sale', si: 'අලුත් අවුරුදු' };
    const form = (m: 'post' | 'put', path: string, x: object = {}, u = admin) => u.call(m, path).send({ title, link: '/shop?category=clothing', ...x });
    const add = (x: object = {}) => withFile(admin, (fileKey) => form('post', '/admin/banners', { fileKey, ...x }));
    await form('post', '/admin/banners', {}, nimal).expect(403);
    expect(await code(form('post', '/admin/banners'), 400)).toBe('FILE_MISSING');
    for (const link of ['https://evil.lk', '//evil.lk', '/\\evil.lk', 'javascript:alert(1)']) await add({ link }).expect(400);
    await add({ title: { si: 'x' } }).expect(400);
    const [b] = (await add().expect(201)).body;
    await add({ startsAt: '2030-01-01T00:00:00Z' }).expect(201);
    await admin.call('put', '/admin/featured-products').send({ productIds: [plain.id, bag.id] }).expect(200);
    const home = async () => (await w.http().get('/api/home').expect(200)).body;
    expect((await home()).banners).toEqual([{ id: b.id, title: { en: 'New year sale', si: 'අලුත් අවුරුදු' }, imageUrl: b.imageUrl, link: '/shop?category=clothing' }]);
    expect((await home()).featured.map((p: any) => p.id)).toEqual([plain.id, bag.id]);
    await farm.call('patch', '/seller/store').send({}).expect(200);
    await w.db.query(`UPDATE products SET status = 'hidden' WHERE id = $1`, [plain.id]);
    expect((await home()).featured.map((p: any) => p.id)).toEqual([bag.id]);
    expect(await code(admin.call('put', '/admin/featured-products').send({ productIds: [plain.id] }), 400)).toBe('NOT_LIVE');
    await w.db.query(`UPDATE products SET status = 'live' WHERE id = $1`, [plain.id]);
    expect((await form('put', `/admin/banners/${b.id}`, { isActive: false }).expect(200)).body.find((x: any) => x.id === b.id)).toMatchObject({ isActive: false, imageUrl: b.imageUrl });
    expect((await home()).banners).toEqual([]);
    expect((await admin.call('delete', `/admin/banners/${b.id}`).expect(200)).body).toHaveLength(1);
  });
  it('publishes policy pages in versions (ADM-01)', async () => {
    await w.http().get('/api/pages/privacy').expect(404);
    await w.http().get('/api/pages/something').expect(400);
    const text = (en: string) => ({ title: { en: 'Privacy' }, content: { en } });
    await nimal.call('put', '/admin/pages/privacy').send(text('x')).expect(403);
    await Promise.all(['One', 'Two', 'Three'].map((t) => admin.call('put', '/admin/pages/privacy').send(text(t)).expect(200)));
    expect((await w.http().get('/api/pages/privacy').expect(200)).body.version).toBe(3);
    expect((await admin.call('get', '/admin/pages/privacy/versions').expect(200)).body.map((v: any) => v.version)).toEqual([3, 2, 1]);
    expect(await code(admin.call('put', '/admin/pages/privacy').send({ ...text('Late'), version: 2 }), 409)).toBe('PAGE_CHANGED');
    await admin.call('put', '/admin/pages/privacy').send({ ...text('Four'), version: 3 }).expect(200);
    const list = (await w.http().get('/api/pages').expect(200)).body;
    expect(list).toMatchObject([{ slug: 'privacy', title: { en: 'Privacy' }, languages: ['en'] }]);
    expect(list[0].content).toBeUndefined();
  });
  it('manages categories and towns (ADM-01, PRD-09)', async () => {
    const names = { nameEn: 'Toys', nameSi: 'සෙල්ලම් බඩු', nameTa: 'பொம்மைகள்' };
    await craft.call('post', '/admin/categories').send({ slug: 'toys', ...names }).expect(403);
    const main = (await admin.call('post', '/admin/categories').send({ slug: 'toys', ...names }).expect(201)).body.find((c: any) => c.slug === 'toys');
    expect(await code(admin.call('post', '/admin/categories').send({ slug: 'toys', ...names }), 409)).toBe('SLUG_USED');
    const sub = (await admin.call('post', '/admin/categories').send({ slug: 'wooden-toys', parentId: main.id, ...names }).expect(201)).body.find((c: any) => c.slug === 'wooden-toys');
    expect(await code(admin.call('post', '/admin/categories').send({ slug: 'deep', parentId: sub.id, ...names }), 400)).toBe('PARENT');
    const tree = async () => (await w.http().get('/api/categories')).body.map((c: any) => c.slug);
    expect(await tree()).toContain('toys');
    await admin.call('patch', `/admin/categories/${main.id}`).send({ isRestricted: true }).expect(200);
    expect(await tree()).not.toContain('toys');
    const town = { districtId: RATNAPURA, nameEn: 'New Town', nameSi: 'නව නගරය', nameTa: 'புதிய நகரம்' };
    const t = (await admin.call('post', '/admin/towns').send(town).expect(201)).body;
    expect(await code(admin.call('post', '/admin/towns').send({ ...town, nameEn: 'new town' }), 409)).toBe('TOWN_EXISTS');
    await admin.call('put', `/admin/towns/${t.id}`).send({ nameEn: 'Newer Town', nameSi: 'x', nameTa: 'x' }).expect(200);
    expect(JSON.stringify((await w.http().get('/api/places')).body)).toContain('Newer Town');
    await nimal.call('post', '/admin/towns').send(town).expect(403);
    expect(craftStore.rating).toEqual({ average: null, count: 0 });
  });
});
