import { ReturnSupportService } from '../src/modules/returns/services/return-support.service.js';
import { start, type World, putFile, withFile } from './helpers.js';
import { paidKit } from './paid.js';
import { shopKit, type User } from './shop.js';

describe('Reviews, returns, support and reports (REV, RET, SUP, REP)', () => {
  let w: World, kit: Awaited<ReturnType<typeof shopKit>>, k: ReturnType<typeof paidKit>, admin: User, finance: User, support: User, nimal: User, saman: User, craft: User, farm: User, craftSlug: string, address: string, courier: string;
  let basket: any, mat: any, greens: any;

  beforeAll(async () => {
    w = await start();
    kit = await shopKit(w); k = paidKit(w); admin = kit.admin;
    finance = await w.user('Finance', 'finance'); support = await w.user('Sunil Helper', 'support');
    ({ seller: craft, slug: craftSlug } = await kit.newSeller('Craft House'));
    ({ seller: farm } = await kit.newSeller('Green Farm'));
    courier = (await admin.call('post', '/admin/couriers').send({ name: 'Island Express', sameDistrictCharge: 350, sameProvinceCharge: 400, islandwideCharge: 500 }).expect(201)).body.id;
    await k.delivery(craft, { courier: { enabled: true, courierIds: [courier] } }); await k.delivery(farm);
    basket = await kit.live({ price: 1000, variants: [{ stock: 500 }] }, craft);
    mat = await kit.live({ price: 700, variants: [{ stock: 500 }], texts: { en: { name: 'Reed Mat', description: 'x' } } }, craft);
    const fresh = (await w.http().get('/api/categories')).body.find((c: any) => c.slug === 'vegetables').children[0].id;
    greens = await kit.live({ price: 300, categoryId: fresh, unit: 'kg', ingredients: 'Greens', shelfLife: '2 days', variants: [{ stock: 500 }], texts: { en: { name: 'Mukunuwenna', description: 'x' } } }, farm);
    nimal = await w.user('Nimal Silva'); saman = await w.user('Saman');
    address = await k.addressOf(nimal);
  }, 60_000);
  afterAll(() => w.app.close());
  beforeEach(async () => { await w.redis.flushdb(); await w.db.query('DELETE FROM cart_items'); });

  const v = (p: any) => p.variants[0].id as string;
  const code = (r: any, status: number) => k.code(r, status);
  async function bought(items: [any, number][], x: Parameters<typeof k.buy>[3] = {}, deliver = true) {
    const o = await k.buy(nimal, address, items.map(([p, n]) => [v(p), n]), x);
    if (deliver) for (const p of o.parcels) await k.deliver(p.store.slug === craftSlug ? craft : farm, p.id, p.delivery.method === 'courier' ? 'IEX1' : undefined);
    return (await nimal.call('get', `/me/orders/${o.number}`)).body;
  }
  const item = (o: any, p: any) => { for (const x of o.parcels) for (const i of x.items) if (i.productId === p.id) return { parcelId: x.id, itemId: i.id }; throw new Error('no item'); };
  /** A return, usually with a photo. */
  function ask(o: any, p: any, x: any = {}, photo = true, u = nimal) {
    const f: any = { ...item(o, p), quantity: 1, reason: 'damaged', description: 'It is broken', ...x };
    const send = (files?: object[]) => u.call('post', '/me/returns').send({ ...f, files });
    return photo ? withFile(u, (key) => send([{ key, name: 'broken.png' }])) : send();
  }
  const asked = async (...a: Parameters<typeof ask>) => (await ask(...a).expect(201)).body;
  const answer = (id: string, body: object, u = craft) => u.call('post', `/seller/returns/${id}/answer`).send(body);
  const decide = (id: string, body: object, u = support) => u.call('post', `/admin/returns/${id}/decide`).send(body);
  const mine = (id: string, what: string, body: object = {}) => nimal.call('post', `/me/returns/${id}/${what}`).send(body);
  const ledger = async (parcelId: string) => Object.fromEntries((await w.db.query('SELECT type, sum(amount)::text AS a FROM ledger_entries WHERE suborder_id = $1 GROUP BY type', [parcelId])).map((r: any) => [r.type, r.a]));
  const refunds = async (parcelId: string) => (await w.db.query('SELECT amount FROM refunds WHERE suborder_id = $1 ORDER BY number', [parcelId])).map((r: any) => r.amount);
  const stock = async (p: any) => (await w.db.query('SELECT stock FROM product_variants WHERE id = $1', [v(p)]))[0].stock;
  const status = async (o: any, i = 0) => (await nimal.call('get', `/me/orders/${o.number}`)).body.parcels[i].status;
  const returnClock = () => w.app.get(ReturnSupportService).run();

  describe('reviews', () => {
    let o: any, parcelId: string;
    const write = (x = {}, u = nimal) => u.call('post', '/me/reviews').send({ parcelId, productId: basket.id, rating: 5, text: 'Very good', ...x });
    const shown = async () => { const p = (await w.http().get(`/api/products/${basket.slug}`)).body.rating, s = (await w.http().get(`/api/stores/${craftSlug}`)).body.rating; return [p.average, p.count, s.average, s.count]; };
    const reviewId = async (stars: number) => (await w.db.query('SELECT id FROM product_reviews WHERE rating = $1 LIMIT 1', [stars]))[0].id as string;

    it('accepts one review for each delivered purchase (REV-01, REV-02)', async () => {
      o = await bought([[basket, 1], [mat, 1]], {}, false); parcelId = o.parcels[0].id;
      expect(await code(write(), 409)).toBe('NOT_DELIVERED');
      await k.deliver(craft, parcelId);
      expect((await nimal.call('get', '/me/reviews/to-write').expect(200)).body).toHaveLength(2);
      expect(await code(write({}, saman), 404)).toBe('ORDER_NOT_FOUND');
      expect(await code(write({}, craft), 404)).toBe('PURCHASE_NOT_FOUND');
      expect(await code(write({ productId: greens.id }), 404)).toBe('PURCHASE_NOT_FOUND');
      for (const x of [{ rating: 0 }, { rating: 6 }, { rating: 4.5 }]) await write(x).expect(400);
      const all = await Promise.all([write(), write(), write()]);
      expect(all.map((r) => r.status).sort()).toEqual([204, 409, 409]);
      expect(await shown()).toEqual([5, 1, 5, 1]);
      await write({ productId: mat.id, rating: 2, text: undefined }).expect(204);
      expect(await shown()).toEqual([5, 1, 3.5, 2]);
      expect((await nimal.call('get', '/me/reviews/to-write')).body).toEqual([]);
    });
    it('shows short names, the newest first, and the shop replies once (REV-03, REV-10)', async () => {
      const second = await bought([[basket, 1]]);
      await write({ parcelId: second.parcels[0].id, rating: 1, text: 'Not good' }).expect(204);
      const read = async (sort = '') => (await w.http().get(`/api/products/${basket.slug}/reviews${sort}`).expect(200)).body;
      const list = await read();
      expect(list.items.map((r: any) => [r.rating, r.by])).toEqual([[1, 'Nimal S.'], [5, 'Nimal S.']]);
      expect(list.stars).toEqual({ 5: 1, 4: 0, 3: 0, 2: 0, 1: 1 });
      expect((await read('?sort=highest')).items.map((r: any) => r.rating)).toEqual([5, 1]);
      expect((await read('?sort=lowest')).items.map((r: any) => r.rating)).toEqual([1, 5]);
      expect((await w.http().get(`/api/stores/${craftSlug}/reviews`).expect(200)).body.total).toBe(3);
      // A shop sees which reviews with words wait for its answer.
      const mine = async () => (await craft.call('get', '/seller/reviews?list=to-answer').expect(200)).body;
      expect([(await mine()).items.map((r: any) => r.rating), (await mine()).counts]).toEqual([[1, 5], { 'to-answer': 2, all: 3 }]);
      const id = await reviewId(1);
      await farm.call('post', `/seller/reviews/${id}/reply`).send({ text: 'x' }).expect(404);
      await craft.call('post', `/seller/reviews/${id}/reply`).send({ text: 'Sorry' }).expect(204);
      expect(await code(craft.call('post', `/seller/reviews/${id}/reply`).send({ text: 'Again' }), 409)).toBe('ALREADY_REPLIED');
      expect((await craft.call('get', '/seller/reviews').expect(200)).body.items[0]).toMatchObject({ rating: 1, reply: 'Sorry', product: { name: { en: 'Reed Basket' } } });
      expect([(await mine()).total, (await nimal.call('get', '/me/reviews')).body.items[0].shop]).toEqual([1, 'Craft House']);
    });
    it('lets an administrator keep, hide and show a review, with a record (REV-05 to REV-07)', async () => {
      const id = await reviewId(1);
      const act = (what: string, u = admin, kind = 'customer') => u.call('post', `/admin/reviews/${kind}/${id}/${what}`).send({ reason: 'Bad words' });
      await w.http().post(`/api/reviews/customer/${id}/report`).send({ reason: 'x' }).expect(401);
      expect(await code(nimal.call('post', `/reviews/customer/${id}/report`).send({ reason: 'x' }), 403)).toBe('OWN_REVIEW');
      for (let i = 0; i < 2; i++) await craft.call('post', `/reviews/customer/${id}/report`).send({ reason: 'Not true' }).expect(204);
      const list = async (q: string) => (await admin.call('get', `/admin/reviews?${q}`).expect(200)).body.items;
      const [r] = await list('state=reported');
      expect([r.id, r.reports.length, r.about, r.shop, r.writer]).toEqual([id, 1, 'Reed Basket', 'Craft House', 'Nimal Silva']);
      expect([r.reports[0].by, r.slug, r.number]).toEqual([expect.any(String), basket.slug, expect.stringMatching(/^ORD-/)]);
      expect((await list(`q=${r.number}`)).map((x: any) => x.id)).toEqual([id]);
      expect((await list('stars=5')).every((x: any) => x.rating === 5)).toBe(true);
      expect(await list('q=no%25such')).toEqual([]);
      for (const u of [support, craft]) await act('hide', u).expect(403);
      await act('keep').expect(204);
      expect(await list('state=reported')).toEqual([]);
      await act('hide').expect(204);
      await act('hide').expect(409);
      expect(await shown()).toEqual([5, 1, 3.5, 2]);
      expect((await nimal.call('get', '/me/reviews')).body.items.find((x: any) => x.id === id)).toMatchObject({ removed: true, removedReason: 'Bad words' });
      expect((await k.events(nimal)).find((e) => e.event === 'review.hidden')).toMatchObject({ body: 'Reed Basket\nReason: Bad words' });
      expect(await code(write({ parcelId: (await w.db.query('SELECT suborder_id AS s FROM product_reviews WHERE id = $1', [id]))[0].s }), 409)).toBe('ALREADY_REVIEWED');
      await craft.call('post', `/seller/reviews/${id}/reply`).send({ text: 'x' }).expect(404);
      await act('show').expect(204);
      expect(await shown()).toEqual([3, 2, 2.7, 3]);
      expect((await list('stars=1'))[0].decisions.map((d: any) => [d.what, d.reason])).toEqual([['keep', 'Bad words'], ['hide', 'Bad words'], ['show', 'Bad words']]);
      expect((await admin.call('get', '/admin/reviews')).body.counts).toEqual({ reported: 0, hidden: 0, all: 3 });
      expect((await w.db.query(`SELECT action FROM audit_log WHERE entity_id = $1 ORDER BY created_at`, [id])).map((x: any) => x.action)).toEqual(['review.keep', 'review.hide', 'review.show']);
    });
    it('orders products and shops by the fair score, and filters by stars (REV-09, SRC-02, SRC-03)', async () => {
      const list = async (q: string) => (await w.http().get(`/api/products?${q}`).expect(200)).body.items.map((p: any) => p.name.en);
      // Basket (40+6)/12 = 3.83, mat (40+2)/11 = 3.82, greens without reviews 40/10 = 4.
      expect(await list('sort=rating')).toEqual(['Mukunuwenna', 'Reed Basket', 'Reed Mat']);
      expect(await list('minRating=3')).toEqual(['Reed Basket']);
      expect((await w.http().get('/api/stores')).body.items.map((s: any) => s.name)).toEqual(['Green Farm', 'Craft House']);
    });
  });

  describe('returns', () => {
    it('gives money back in parts, and takes the sale and the commission from the seller (RET-01 to RET-05)', async () => {
      await admin.call('post', '/admin/promo-codes').send({ code: 'SAVE10', type: 'percent', value: 10, startsAt: '2026-01-01', endsAt: '2030-01-01' }).expect(201);
      const o = await bought([[basket, 3]], { promoCode: 'SAVE10', fee: 95 });
      const id = o.parcels[0].id;
      expect([o.total, (await ledger(id)).commission]).toEqual(['2900.00', '-240.00']);
      expect(await code(ask(o, basket, {}, false), 422)).toBe('PHOTO_NEEDED');
      expect(await code(ask(o, basket, { quantity: 4 }), 422)).toBe('QUANTITY');
      expect(await code(ask(o, basket, {}, true, saman), 404)).toBe('ORDER_NOT_FOUND');
      await ask(o, basket, {}, true, craft).expect(404);
      const two = await Promise.all([ask(o, basket), ask(o, basket)]);
      expect(two.map((r) => r.status).sort()).toEqual([201, 409]);
      const r = two.find((x) => x.status === 201)!.body;
      expect(r).toMatchObject({ status: 'requested', waitingFor: 'seller', quantity: 1, files: [{ from: 'customer' }] });
      expect((await k.events(craft)).some((e) => e.title === `Return request ${r.number}`)).toBe(true);
      await answer(r.id, { decision: 'refund' }, farm).expect(404);
      expect(await code(answer(r.id, { decision: 'refund', amount: 900.01 }), 422)).toBe('REFUND_TOO_HIGH');
      // Half of the money, so the customer must agree.
      expect((await answer(r.id, { decision: 'refund', amount: 450 }).expect(200)).body).toMatchObject({ status: 'approved', waitingFor: 'customer', needsAgreement: true });
      expect(await refunds(id)).toEqual([]);
      const both = await Promise.all([mine(r.id, 'agree', { agree: true }), mine(r.id, 'agree', { agree: true })]);
      expect(both.map((x) => x.status).sort()).toEqual([200, 409]);
      expect(await refunds(id)).toEqual(['450.00']);
      expect(await ledger(id)).toMatchObject({ sale: '3000.00', refund: '-500.00', refund_commission: '40.00' });
      // The other two, with the delivery. The product comes back and can be sold again (RET-06).
      const before = await stock(basket);
      const r2 = await asked(o, basket, { quantity: 2 });
      expect((await answer(r2.id, { decision: 'refund', sendBack: true, withDelivery: true }).expect(200)).body).toMatchObject({ status: 'approved', waitingFor: 'customer', refund: { products: '1800.00', delivery: '200.00' } });
      expect((await craft.call('post', `/seller/returns/${r2.id}/received`).send({ canBeSold: true }).expect(200)).body).toMatchObject({ status: 'refunded', waitingFor: null, refund: { state: { status: 'requested', amount: '2000.00' } } });
      expect(await stock(basket)).toBe(before + 2);
      expect(await ledger(id)).toMatchObject({ refund: '-2500.00', refund_delivery: '-200.00', refund_commission: '200.00' });
      // 500 of the products stay with the seller: 500 - 8% - fee 95.
      await k.ago(id, 8 * 24); await k.clock();
      expect(await status(o)).toBe('completed');
      expect((await w.db.query('SELECT sum(amount) AS s FROM ledger_entries WHERE suborder_id = $1', [id]))[0].s).toBe('365.00');
      expect(await code(ask(o, basket), 409)).toBe('RETURN_TIME_OVER');
      // The statement shows the lines, and nobody can change them.
      await expect(w.db.query(`UPDATE ledger_entries SET amount = 1 WHERE type = 'refund'`)).rejects.toThrow();
    });
    it('replaces a product, and support helps when it never comes', async () => {
      const o = await bought([[mat, 1]]);
      const r = await asked(o, mat, { reason: 'wrong', description: 'Wrong colour' }, false);
      await craft.call('post', `/seller/returns/${r.id}/replacement-sent`).send({}).expect(409);
      await answer(r.id, { decision: 'replace' }).expect(200);
      await k.ago(o.parcels[0].id, 8 * 24); await k.clock();
      expect(await status(o)).toBe('delivered'); // the money waits while the return is open
      await craft.call('post', `/seller/returns/${r.id}/replacement-sent`).send({ trackingNumber: 'T1' }).expect(200);
      await mine(r.id, 'withdraw').expect(409);
      expect((await mine(r.id, 'support', { reason: 'It never came' }).expect(200)).body.waitingFor).toBe('support');
      await mine(r.id, 'replacement-received').expect(200);
      await k.clock();
      expect(await status(o)).toBe('completed');
      expect(await refunds(o.parcels[0].id)).toEqual([]);
    });
    it('sends a refusal to support, who decides (RET-02, D5)', async () => {
      const o = await bought([[basket, 1], [mat, 1]]);
      const r = await asked(o, basket);
      expect(await code(answer(r.id, { decision: 'refuse' }), 422)).toBe('REASON_NEEDED');
      expect(await code(answer(r.id, { decision: 'refuse', text: 'The customer dropped it', fault: 'customer' }), 422)).toBe('PROOF_NEEDED');
      expect(await code(decide(r.id, { decision: 'refund', text: 'x' }), 409)).toBe('STATUS'); // not their turn yet
      expect((await answer(r.id, { decision: 'refuse', text: 'It was fine' }).expect(200)).body).toMatchObject({ status: 'refused', waitingFor: 'support' });
      expect((await support.call('get', '/admin/returns?waiting=true').expect(200)).body.items.map((x: any) => x.id)).toContain(r.id);
      await nimal.call('get', '/admin/returns').expect(403);
      await decide(r.id, { decision: 'refund', text: 'x' }, finance).expect(403);
      expect(await code(decide(r.id, { decision: 'refund' }), 422)).toBe('REASON_NEEDED');
      const done = await Promise.all([1, 2, 3].map(() => decide(r.id, { decision: 'refund', text: 'The photo shows it' })));
      expect(done.map((x) => x.status).sort()).toEqual([200, 409, 409]);
      expect(await refunds(o.parcels[0].id)).toEqual(['1000.00']);
      const m = await asked(o, mat, { reason: 'missing' }, false);
      expect(await code(answer(m.id, { decision: 'refund', sendBack: true }), 422)).toBe('NOTHING_TO_SEND');
      await answer(m.id, { decision: 'refuse', text: 'It was inside' }).expect(200);
      expect((await decide(m.id, { decision: 'refuse', text: 'The weight was right' }).expect(200)).body).toMatchObject({ status: 'closed', outcome: 'refused' });
      expect(await code(ask(o, mat, { reason: 'missing' }, false), 422)).toBe('QUANTITY');
      expect((await k.events(nimal)).some((e) => e.body.includes('The weight was right'))).toBe(true);
    });
    it('lets ApePola pay when the seller proves that the courier did it (RET-08)', async () => {
      const o = await bought([[basket, 1]], { delivery: [{ storeId: (await craft.call('get', '/seller/store')).body.id, key: `courier:${courier}` }] });
      const id = o.parcels[0].id;
      const r = await asked(o, basket);
      const proof = (await craft.call('post', `/seller/returns/${r.id}/answer`).send({ decision: 'refuse', text: 'The courier broke it', fault: 'courier', files: [{ key: await putFile(craft) }] }).expect(200)).body;
      const f = proof.files.find((x: any) => x.from === 'seller');
      expect((await nimal.call('get', `/me/returns/${r.id}/files/${f.id}`).expect(200)).body.url).toContain('sig=');
      await saman.call('get', `/me/returns/${r.id}/files/${f.id}`).expect(404);
      await farm.call('get', `/seller/returns/${r.id}`).expect(404);
      expect((await decide(r.id, { decision: 'refund', withDelivery: true, fault: 'courier', text: 'Courier damage' }).expect(200)).body).toMatchObject({ status: 'refunded', fault: 'courier', claim: { status: 'open', claimedAmount: '1350.00' } });
      expect(await refunds(id)).toEqual(['1350.00']);
      const l = await ledger(id);
      expect([l.sale, l.refund, l.refund_commission]).toEqual(['1000.00', undefined, undefined]);
      const [c] = (await finance.call('get', '/admin/courier-claims?status=open').expect(200)).body.items;
      expect([c.number, c.courier]).toEqual([r.number, 'Island Express']);
      await support.call('post', `/admin/courier-claims/${c.id}/received`).send({ amount: 1000, reference: 'B1' }).expect(403);
      await finance.call('post', `/admin/courier-claims/${c.id}/received`).send({ amount: 2000, reference: 'B1' }).expect(422);
      await finance.call('post', `/admin/courier-claims/${c.id}/received`).send({ amount: 1000, reference: 'B1' }).expect(204);
      await finance.call('post', `/admin/courier-claims/${c.id}/give-up`).send({ reason: 'x' }).expect(409);
    });
    it('tells the website what can be returned, how much, where to, and who is next', async () => {
      const o = await bought([[basket, 3], [greens, 1]]);
      const [a, b] = [item(o, basket), item(o, greens)];
      const options = async (id = a.parcelId, u = nimal) => (await u.call('get', `/me/returns/options?parcelId=${id}`).expect(200)).body.items[0];
      expect(await options()).toMatchObject({ id: a.itemId, isFresh: false, left: 3, inTime: true, openReturnId: null });
      await k.ago(b.parcelId, 25);
      expect(await options(b.parcelId)).toMatchObject({ isFresh: true, inTime: false });
      for (const u of [saman, craft]) await u.call('get', `/me/returns/options?parcelId=${a.parcelId}`).expect(404);
      const counts = async (u: User, path: string) => (await u.call('get', path).expect(200)).body.counts;
      const before = await counts(craft, '/seller/returns');
      const r = await asked(o, basket, { quantity: 2 });
      expect(r).toMatchObject({ most: { products: '2000.00', delivery: '200.00' }, sendBackTo: null });
      expect(await options()).toMatchObject({ left: 1, openReturnId: r.id });
      expect(await counts(craft, '/seller/returns')).toEqual({ ...before, seller: before.seller + 1 });
      const inList = async (u: User, path: string) => (await u.call('get', path).expect(200)).body.items.some((x: any) => x.id === r.id);
      // The list and the return itself agree at every step.
      const next = async (who: string) => {
        expect((await nimal.call('get', `/me/returns/${r.id}`)).body.waitingFor).toBe(who === 'nobody' ? null : who);
        for (const x of ['seller', 'customer', 'support', 'nobody']) expect(await inList(craft, `/seller/returns?size=50&waitingFor=${x}`)).toBe(x === who);
      };
      await next('seller');
      await answer(r.id, { decision: 'refund', amount: 100, sendBack: true }).expect(200);
      await next('customer');
      await mine(r.id, 'agree', { agree: false }).expect(200);
      await next('support');
      expect(await inList(support, '/admin/returns?waitingFor=support&size=50')).toBe(true);
      expect((await support.call('get', `/admin/returns/${r.id}`)).body.people).toMatchObject({ customer: { name: 'Nimal Silva' } });
      expect(r.people).toBeUndefined();
      expect((await decide(r.id, { decision: 'refund', sendBack: true, text: 'Give it back first' }).expect(200)).body.sendBackTo).toMatchObject({ address: expect.any(String) });
      await next('customer');
      expect((await k.events(nimal)).some((e) => e.body.includes('Give it back first'))).toBe(true);
      await craft.call('post', `/seller/returns/${r.id}/received`).send({ canBeSold: false }).expect(200);
      await next('nobody');
      // The delivery money was not given back yet, but the products were.
      const last = await asked(o, basket);
      expect(last.most).toEqual({ products: '1000.00', delivery: '200.00' });
      await mine(last.id, 'withdraw').expect(200);
      expect(await options()).toMatchObject({ left: 1, openReturnId: null });
    });
    it('needs a courier and a proof before ApePola pays', async () => {
      const o = await bought([[basket, 1]]);
      const r = await asked(o, basket);
      await answer(r.id, { decision: 'refuse', text: 'No' }).expect(200);
      expect(await code(decide(r.id, { decision: 'refund', fault: 'courier', text: 'x' }), 422)).toBe('NO_COURIER');
      expect(await code(decide(r.id, { decision: 'refund', fault: 'customer', text: 'x' }), 422)).toBe('FAULT');
      expect(await refunds(o.parcels[0].id)).toEqual([]);
      await mine(r.id, 'withdraw').expect(200);
      await asked(o, basket); // withdrawn, so it is possible again
    });
    it('gives fresh food only one day, and always wants a photo (D4)', async () => {
      const o = await bought([[greens, 2]]);
      expect(await code(ask(o, greens, { reason: 'missing' }, false), 422)).toBe('PHOTO_NEEDED');
      await k.ago(o.parcels[0].id, 25);
      expect(await code(ask(o, greens), 409)).toBe('RETURN_TIME_OVER');
      const waiting = await bought([[greens, 1]], {}, false);
      expect(await code(ask(waiting, greens), 409)).toBe('RETURN_TIME_OVER');
    });
    it('moves a return to support after 2 days without an answer (RET-02)', async () => {
      const o = await bought([[basket, 1]]);
      const r = await asked(o, basket);
      await returnClock();
      expect((await nimal.call('get', `/me/returns/${r.id}`)).body.waitingFor).toBe('seller');
      await w.db.query(`UPDATE return_requests SET answer_by = now() - interval '2 seconds' WHERE id = $1`, [r.id]);
      await returnClock(); await returnClock();
      const now = (await craft.call('get', `/seller/returns/${r.id}`).expect(200)).body;
      expect([now.waitingFor, now.history.map((h: any) => h.step)]).toEqual(['support', ['asked', 'no_answer']]);
      expect(await code(answer(r.id, { decision: 'refund' }), 409)).toBe('STATUS');
      await decide(r.id, { decision: 'replace', text: 'Please replace it' }).expect(200);
      await craft.call('post', `/seller/returns/${r.id}/replacement-sent`).send({}).expect(200);
      await w.db.query(`UPDATE return_requests SET replacement_sent_at = now() - interval '8 days' WHERE id = $1`, [r.id]);
      await returnClock();
      expect((await nimal.call('get', `/me/returns/${r.id}`)).body).toMatchObject({ status: 'closed', outcome: 'replace' });
    });
    it('looks at returns that nobody moves for 14 days', async () => {
      const o = await bought([[basket, 1]]);
      const r = await asked(o, basket);
      await answer(r.id, { decision: 'refund', sendBack: true }).expect(200);
      await w.db.query(`UPDATE return_requests SET answered_at = now() - interval '15 days' WHERE id = $1`, [r.id]);
      await returnClock();
      expect((await nimal.call('get', `/me/returns/${r.id}`)).body.waitingFor).toBe('support');
    });
    it('does not let staff decide about their own order', async () => {
      const helper = await w.user('Helper', 'support');
      const o = await k.buy(helper, await k.addressOf(helper), [[v(basket), 1]]);
      await k.deliver(craft, o.parcels[0].id);
      const r = (await ask(o, basket, {}, true, helper).expect(201)).body;
      await answer(r.id, { decision: 'refuse', text: 'No' }).expect(200);
      expect(await code(decide(r.id, { decision: 'refund', text: 'x' }, helper), 403)).toBe('OWN_RETURN');
    });
  });

  describe('support tickets', () => {
    it('holds the money of the parcel while a dispute is open (SUP-03)', async () => {
      const o = await bought([[greens, 5]]);
      const id = o.parcels[0].id;
      const open = (x: any, u = nimal) => u.call('post', '/me/tickets').send({ type: 'delivery', subject: 'Late', text: 'It came late', parcelId: id, ...x });
      await open({}, saman).expect(404);
      const t = (await open({}).expect(201)).body;
      expect(t).toMatchObject({ status: 'open', priority: 'normal', parcel: { number: o.parcels[0].number }, messages: [{ from: 'me', text: 'It came late' }] });
      expect(t.from).toBeUndefined();
      await open({ type: 'other' }, farm).expect(201); // the seller's own question holds nothing
      await k.clock(); // older parcels first
      const start = await k.balance(farm);
      await k.ago(id, 48); await k.clock();
      expect(await status(o)).toBe('completed');
      expect(await k.balance(farm)).toEqual(start);
      const { LedgerService } = await import('../src/modules/settlements/services/ledger.service.js');
      await w.app.get(LedgerService).releaseAll();
      expect(await k.balance(farm)).toEqual(start);
      await support.call('patch', `/admin/tickets/${t.id}`).send({ status: 'resolved' }).expect(200);
      // 1500 + 200 delivery - 8%
      expect(Number((await k.balance(farm))[1]) - Number(start[1])).toBe(1580);
    });
    it('shows support who waits for an answer', async () => {
      const list = async (q: string, u = support) => (await u.call('get', `/admin/tickets?size=100&${q}`).expect(200)).body;
      const t = (await saman.call('post', '/me/tickets').send({ type: 'other', subject: 'Opening hours', text: 'When do you answer?' }).expect(201)).body;
      expect(t.lastFrom).toBe('me');
      const where = async () => { const out = []; for (const l of ['answer', 'waiting', 'escalated', 'resolved']) { const r = await list(`list=${l}`); expect(r.counts[l]).toBe(r.total); if (r.items.some((x: any) => x.id === t.id)) out.push(l); } return out; };
      expect(await where()).toEqual(['answer']);
      const officers = (await support.call('get', '/admin/tickets/officers').expect(200)).body;
      expect(officers).toContainEqual({ id: support.id, name: 'Sunil Helper' });
      expect(officers.some((x: any) => x.id === saman.id)).toBe(false);
      await saman.call('get', '/admin/tickets/officers').expect(403);
      expect((await support.call('post', `/admin/tickets/${t.id}/messages`).send({ text: 'Every day' }).expect(200)).body.messages[1].officer).toBe('Sunil Helper');
      expect(await where()).toEqual(['waiting']);
      const mine = (await saman.call('get', `/me/tickets/${t.id}`).expect(200)).body;
      expect([mine.lastFrom, mine.messages[1].officer]).toEqual(['support', undefined]);
      await saman.call('post', `/me/tickets/${t.id}/messages`).send({ text: 'Also on Poya days?' }).expect(200);
      await support.call('patch', `/admin/tickets/${t.id}`).send({ status: 'escalated' }).expect(200);
      expect(await where()).toEqual(['answer', 'escalated']);
      await support.call('patch', `/admin/tickets/${t.id}`).send({ status: 'resolved' }).expect(200);
      expect(await where()).toEqual(['resolved']);
    });
    it('keeps the messages, files, priority and officer, and opens again after a new message (SUP-01, SUP-02)', async () => {
      const t = (await nimal.call('post', '/me/tickets').send({ type: 'account', subject: 'My email', text: 'Please help', files: [{ key: await putFile(nimal), name: 'screen.png' }] }).expect(201)).body;
      const file = t.messages[0].files[0];
      expect(file.name).toBe('screen.png');
      expect((await nimal.call('get', `/me/tickets/${t.id}/files/${file.id}`).expect(200)).body.url).toContain('sig=');
      for (const path of [`/me/tickets/${t.id}`, `/me/tickets/${t.id}/files/${file.id}`]) await saman.call('get', path).expect(404);
      await saman.call('post', `/me/tickets/${t.id}/messages`).send({ text: 'x' }).expect(404);
      await nimal.call('get', '/admin/tickets').expect(403);
      await support.call('patch', `/admin/tickets/${t.id}`).send({ assignedTo: saman.id }).expect(400);
      const a = (await support.call('post', `/admin/tickets/${t.id}/messages`).send({ text: 'Done' }).expect(200)).body;
      expect(a).toMatchObject({ status: 'in_progress', assignedTo: { name: 'Sunil Helper' }, from: { name: 'Nimal Silva', as: 'customer' }, messages: [{ from: 'user' }, { from: 'support' }] });
      expect((await k.events(nimal)).map((e) => e.event)).toContain('ticket.reply');
      expect((await support.call('patch', `/admin/tickets/${t.id}`).send({ priority: 'high', status: 'escalated' }).expect(200)).body).toMatchObject({ priority: 'high', status: 'escalated' });
      expect((await k.events(admin)).map((e) => e.event)).toContain('staff.new_ticket');
      await support.call('patch', `/admin/tickets/${t.id}`).send({ status: 'resolved' }).expect(200);
      expect((await support.call('get', '/admin/tickets?status=resolved&assigned=me').expect(200)).body.items.map((x: any) => x.id)).toContain(t.id);
      expect((await nimal.call('post', `/me/tickets/${t.id}/messages`).send({ text: 'Still not working' }).expect(200)).body).toMatchObject({ status: 'open', resolvedAt: null });
      expect((await support.call('get', `/admin/tickets?q=${t.number}`).expect(200)).body.total).toBe(1);
    });
  });

  describe('reports', () => {
    it('shows a seller only their own numbers (REP-01, REP-03)', async () => {
      const r = (await craft.call('get', '/seller/report').expect(200)).body;
      const [x] = await w.db.query(`SELECT count(*)::int AS n, sum(s.products_total) AS total, coalesce((SELECT -sum(amount) FROM ledger_entries e WHERE e.type = 'refund' AND e.store_id = s.store_id), 0) AS back FROM suborders s JOIN stores t ON t.id = s.store_id WHERE t.slug = $1 AND s.placed_at IS NOT NULL GROUP BY s.store_id`, [craftSlug]);
      expect([r.totals.orders, Number(r.totals.sales)]).toEqual([x.n, Number(x.total) - Number(x.back)]);
      expect(r.days.reduce((n: number, d: any) => n + Number(d.sales), 0)).toBeCloseTo(Number(r.totals.sales), 2);
      expect(r.bestSellers[0].name.en).toBe('Reed Basket');
      expect(r.now).toMatchObject({ rating: { count: 3 }, pendingOrders: 0 });
      await nimal.call('get', '/seller/report').expect(404);
      await craft.call('get', '/seller/report?from=2026-13-01').expect(400);
      const csv = await craft.call('get', '/seller/statement.csv').expect(200);
      expect(csv.headers['content-type']).toContain('text/csv');
      expect(csv.text).toContain('refund_commission');
      expect(csv.text).not.toContain((await farm.call('get', '/seller/statement')).body.items[0].reference);
    });
    it('shows an administrator the whole marketplace (REP-02)', async () => {
      const cancelled = await bought([[mat, 1]], {}, false);
      await craft.call('post', `/seller/orders/${cancelled.parcels[0].id}/reject`).send({ reason: 'No stock' }).expect(200);
      const r = (await admin.call('get', '/admin/reports').expect(200)).body;
      const sum = (rows: any[]) => rows.reduce((n, x) => n + Number(x.sales), 0);
      expect(sum(r.byDistrict)).toBeCloseTo(Number(r.totals.sales), 2);
      expect(sum(r.byCategory)).toBeCloseTo(Number(r.totals.sales), 2);
      expect(sum(r.days)).toBeCloseTo(Number(r.totals.sales), 2);
      expect(r.days.reduce((n: number, d: any) => n + Number(d.commission), 0)).toBeCloseTo(Number(r.totals.commission), 2);
      expect(r.totals).toMatchObject({ cancelled: 1, sellers: 2, customers: 2 });
      expect(r.cancellationRate).toBeGreaterThan(0); expect(r.refundRate).toBeGreaterThan(0);
      for (const u of [support, craft, nimal]) for (const p of ['/admin/reports', '/admin/reports/commissions.csv']) await u.call('get', p).expect(403);
      const csv = (await finance.call('get', '/admin/reports/commissions.csv').expect(200)).text;
      const net = csv.trim().split('\r\n').slice(1).reduce((n, line) => n + Number(line.split(',').at(-1)), 0);
      expect(net).toBeCloseTo(Number(r.totals.commission), 2);
      expect((await admin.call('get', '/admin/reports?from=2020-01-01&to=2020-01-31').expect(200)).body).toMatchObject({ totals: { orders: 0, sales: '0.00' }, refundRate: 0, byDistrict: [] });
    });
  });
});
