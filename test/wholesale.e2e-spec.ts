import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { colomboDay } from '../src/modules/products/services/availability.js';
import { NotificationEvent } from '../src/modules/notifications/enums/notification-event.enum.js';
import { messageText } from '../src/modules/notifications/services/message-texts.js';
import { Language } from '../src/modules/users/enums/language.enum.js';
import { RequirementsService } from '../src/modules/buying-requirements/services/requirements.service.js';
import { PNG, start, type World, putFile } from './helpers.js';
import { shopKit, type User } from './shop.js';

const [COLOMBO, RATNAPURA, NOWHERE] = [1, 7, 12];
const day = (n: number) => colomboDay(new Date(Date.now() + n * 86_400_000));
type Biz = { u: User; id: string };

describe('Wholesale between businesses (B2B)', () => {
  let w: World, kit: Awaited<ReturnType<typeof shopKit>>, admin: User, port: number;
  let craft: Biz, home: Biz, hotel: Biz, standard: Biz, customer: User;
  let basket: any; // retail price Rs. 1,500

  /** Gives a Business plan, or ends it. */
  async function plan(b: Biz, active = true) {
    await w.db.query(`UPDATE subscriptions SET plan_id = (SELECT id FROM subscription_plans WHERE has_b2b), starts_at = now() - interval '1 hour', ends_at = now() + $2::interval WHERE business_id = $1`, [b.id, active ? '20 days' : '-1 minute']);
  }
  async function shop(name: string, areas: number[]): Promise<Biz> {
    const s = await kit.newSeller(name);
    await s.seller.call('put', '/seller/delivery').send({ own: { enabled: true, areas: areas.map((districtId) => ({ districtId, charge: 200, time: 'Next day' })) }, courier: { enabled: false, courierIds: [] }, pickup: { enabled: true } }).expect(200);
    return { u: s.seller, id: s.businessId };
  }
  /** A business that only buys. */
  async function buyer(name: string): Promise<Biz> {
    const u = await w.user(name);
    await u.call('put', '/seller/application').send({ kind: 'registered', businessName: name, ownerName: 'Kumari Perera', nicNumber: '856543210V', brNumber: 'PV 1234', districtId: COLOMBO }).expect(200);
    for (const t of ['nic', 'br']) await u.call('post', '/seller/application/documents').send({ type: t, fileKey: await putFile(u) }).expect(200);
    const { id } = (await u.call('post', '/seller/application/submit').send({ acceptTerms: true }).expect(200)).body;
    const b = (await admin.call('post', `/admin/sellers/${id}/start-review`).expect(200)).body;
    for (const d of Object.values(b.documentIds)) await admin.call('post', `/admin/documents/${d}/approve`).expect(200);
    await admin.call('post', `/admin/sellers/${id}/approve`).expect(200);
    return { u, id };
  }
  const offer = (x = {}) => ({ productId: basket.id, tiers: [{ minQty: 20, unitPrice: 1200 }, { minQty: 100, unitPrice: 1000 }], productionDays: 7, monthlyCapacity: 500, customisation: 'Colours', ...x });
  const need = (x = {}) => ({ item: 'Reed baskets', categoryId: kit.cat.handicrafts, quantity: 50, unit: 'piece', frequency: 'weekly', districtId: COLOMBO, closesOn: day(10), ...x });
  const quote = (x = {}) => ({ items: [{ name: 'Reed Basket', quantity: 100, unit: 'piece', unitPrice: 1000.5 }], deliveryCharge: 2500, productionDays: 14, paymentTerms: '50% advance', deliveryTerms: 'To the hotel', validUntil: day(5), ...x });
  const code = async (r: any, status: number) => (await r.expect(status)).body.code;
  const chat = async (from: Biz, to: Biz, text = 'Hello') => (await from.u.call('post', '/b2b/conversations').send({ businessId: to.id, text }).expect(201)).body.id as string;
  const events = async (b: Biz, event: string) => ((await w.db.query(`SELECT data FROM notifications WHERE user_id = $1 AND event = $2 AND channel = 'app' ORDER BY created_at`, [b.u.id, event])) as { data: Record<string, string> }[]).map((n) => messageText(event as NotificationEvent, Language.English, n.data));
  const match = () => w.app.get(RequirementsService).matchNew();

  beforeAll(async () => {
    w = await start();
    await w.app.listen(0);
    port = (w.app.getHttpServer().address() as AddressInfo).port;
    kit = await shopKit(w);
    admin = kit.admin;
    craft = await shop('Craft House', [RATNAPURA, COLOMBO]);
    home = await shop('Home Weavers', [RATNAPURA]);
    standard = await shop('Small Shop', [COLOMBO]);
    hotel = await buyer('Gem City Hotel');
    for (const b of [craft, home, hotel]) await plan(b);
    customer = await w.user('Nimal Silva');
    basket = await kit.live({}, craft.u);
    await hotel.u.call('put', '/b2b/profile').send({ type: 'hotel', about: 'A hotel in Colombo' }).expect(200);
  }, 90_000);
  afterAll(() => w.app.close());
  beforeEach(async () => {
    await w.redis.flushdb();
    await w.db.query('TRUNCATE business_blocks, business_reports, business_reviews, wholesale_order_events, wholesale_orders, quotation_items, quotations, inquiry_items, inquiries, requirement_matches, message_files, messages, conversations, buying_requirements, wholesale_price_tiers, wholesale_offers, notifications CASCADE');
    for (const b of [craft, home, hotel]) await plan(b);
  });

  describe('access (B2B-01, B2B-24)', () => {
    it('is only for businesses with an active Business plan', async () => {
      for (const path of ['/b2b/businesses', '/b2b/opportunities', `/b2b/businesses/${craft.id}`]) {
        await w.http().get(`/api${path}`).expect(401);
        expect([403, 404]).toContain((await customer.call('get', path)).status);
        expect(await code(standard.u.call('get', path), 403)).toBe('YOUR_PLAN');
        await hotel.u.call('get', path).expect(200);
      }
      expect(await code(standard.u.call('post', '/b2b/requirements').send(need()), 403)).toBe('YOUR_PLAN');
      expect(await code(standard.u.call('post', '/b2b/conversations').send({ businessId: craft.id, text: 'Hi' }), 403)).toBe('YOUR_PLAN');
      expect(await code(hotel.u.call('post', '/b2b/conversations').send({ businessId: standard.id, text: 'Hi' }), 403)).toBe('NOT_AVAILABLE');
    });
    it('hides a suspended business', async () => {
      const seen = async () => (await hotel.u.call('get', '/b2b/businesses').expect(200)).body.items.map((x: any) => x.name).sort();
      expect(await seen()).toEqual(['Craft House', 'Home Weavers']);
      await w.db.query('UPDATE users SET suspended_at = now() WHERE id = $1', [home.u.id]);
      await w.db.query('UPDATE stores SET is_active = false WHERE business_id = $1', [craft.id]);
      expect(await seen()).toEqual([]);
      await w.db.query('UPDATE users SET suspended_at = NULL WHERE id = $1', [home.u.id]);
      await w.db.query('UPDATE stores SET is_active = true WHERE business_id = $1', [craft.id]);
    });
  });

  describe('directory and offers (B2B-04, 05, 16, 17)', () => {
    it('saves, changes, hides and removes offers', async () => {
      const [o] = (await craft.u.call('post', '/b2b/offers').send(offer()).expect(201)).body;
      expect(o).toMatchObject({ name: { en: 'Reed Basket' }, unit: 'piece', minQty: 20, tiers: [{ minQty: 20, unitPrice: '1200.00' }, { minQty: 100, unitPrice: '1000.00' }] });
      expect(await code(craft.u.call('post', '/b2b/offers').send(offer()), 409)).toBe('OFFER_EXISTS');
      expect(await code(craft.u.call('put', `/b2b/offers/${o.id}`).send(offer({ tiers: [{ minQty: 5, unitPrice: 1500 }] })), 422)).toBe('ABOVE_RETAIL');
      expect(await code(home.u.call('put', `/b2b/offers/${o.id}`).send(offer({ productId: null, name: 'X', unit: 'kg' })), 404)).toBe('OFFER_NOT_FOUND');
      expect(await code(home.u.call('post', '/b2b/offers').send(offer()), 404)).toBe('PRODUCT_NOT_FOUND');
      expect(await code(hotel.u.call('post', '/b2b/offers').send(offer({ productId: null, name: 'X', unit: 'kg' })), 404)).toBe('NO_STORE');
      const seen = async () => (await hotel.u.call('get', `/b2b/businesses/${craft.id}`).expect(200)).body.offers;
      expect(await seen()).toHaveLength(1);
      await craft.u.call('put', `/b2b/offers/${o.id}`).send(offer({ isHidden: true })).expect(200);
      expect(await seen()).toEqual([]);
      await craft.u.call('delete', `/b2b/offers/${o.id}`).expect(204);
      expect((await craft.u.call('get', '/b2b/offers')).body).toEqual([]);
      await craft.u.call('post', '/b2b/offers').send(offer()).expect(201);
    });
    it('searches by business, product, category and district', async () => {
      await home.u.call('post', '/b2b/offers').send(offer({ productId: null, name: 'Coir rope 100%', unit: 'kg' })).expect(201);
      const find = async (q: string) => (await hotel.u.call('get', `/b2b/businesses?${q}`).expect(200)).body.items.map((x: any) => x.name).sort();
      expect(await find('q=basket')).toEqual(['Craft House']);
      expect(await find(`q=${encodeURIComponent('පන්')}`)).toEqual(['Craft House']);
      expect(await find('q=coir')).toEqual(['Home Weavers']);
      expect(await find(`q=${encodeURIComponent('100%')}`)).toEqual(['Home Weavers']);
      expect(await find('q=weavers')).toEqual(['Home Weavers']);
      expect(await find('category=handicrafts')).toHaveLength(2);
      expect(await find('category=dairy')).toEqual([]);
      expect(await find(`districtId=${COLOMBO}`)).toEqual([]);
      const [card] = (await craft.u.call('get', '/b2b/businesses?q=gem').expect(200)).body.items;
      expect(card).toMatchObject({ name: 'Gem City Hotel', type: 'hotel', badge: 'business', storeSlug: null, rating: null, reviews: 0 });
    });
  });

  describe('chat (B2B-02, 03, 06 to 09)', () => {
    it('sends text, own products and files, and counts what is unread', async () => {
      const id = await chat(hotel, craft, 'Do you make 100 baskets?');
      expect(await chat(hotel, craft, 'Hello again')).toBe(id);
      expect(await events(craft, 'business.message')).toHaveLength(1); // one email, not two
      const list = async (b: Biz, q = '') => (await b.u.call('get', `/b2b/conversations?${q}`).expect(200)).body;
      expect(await list(craft)).toMatchObject({ unread: 1, items: [{ id, as: 'supplier', with: { name: 'Gem City Hotel' }, unread: 2, last: { text: 'Hello again', fromMe: false } }] });
      expect((await list(hotel)).unread).toBe(0);
      expect((await list(craft, 'q=100 baskets')).total).toBe(1);
      expect((await list(craft, 'q=nothing')).total).toBe(0);
      expect((await list(craft, 'unread=false')).total).toBe(0);
      const all = (await craft.u.call('get', `/b2b/conversations/${id}/messages`).expect(200)).body;
      expect(all.map((m: any) => m.text)).toEqual(['Hello again', 'Do you make 100 baskets?']);
      await craft.u.call('post', `/b2b/conversations/${id}/read`).send({ seq: all[0].seq }).expect(204);
      expect((await list(craft)).unread).toBe(0);
      expect((await hotel.u.call('get', `/b2b/conversations/${id}`)).body.readByOther).toBe(all[0].seq);

      await craft.u.call('post', `/b2b/conversations/${id}/messages`).send({ productId: basket.id }).expect(201);
      expect(await code(hotel.u.call('post', `/b2b/conversations/${id}/messages`).send({ productId: basket.id }), 404)).toBe('PRODUCT_NOT_FOUND');
      expect(await code(hotel.u.call('post', `/b2b/conversations/${id}/messages`).send({ text: ' ' }), 400)).toBe('MESSAGE_EMPTY');
      const m = (await hotel.u.call('post', `/b2b/conversations/${id}/messages`).send({ text: 'The plan', files: [{ key: await putFile(hotel.u), name: 'සැලැස්ම.png' }, { key: await putFile(hotel.u, Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(50)])), name: 'plan.pdf' }] }).expect(201)).body;
      expect(m).toMatchObject({ text: 'The plan', fromMe: true, files: [{ name: 'සැලැස්ම.png' }, { name: 'plan.pdf' }] });
      await hotel.u.call('post', `/b2b/conversations/${id}/messages`).send({ files: [{ key: await putFile(hotel.u, Buffer.from('MZ program')), name: 'x.png' }] }).expect(400);
      const newer = (await craft.u.call('get', `/b2b/conversations/${id}/messages?after=${all[0].seq}`)).body;
      expect(newer.map((x: any) => x.product?.name.en ?? x.text)).toEqual(['Reed Basket', 'The plan']);
      const link = (await craft.u.call('get', `/b2b/conversations/${id}/files/${m.files[0].id}`).expect(200)).body;
      expect(Buffer.from(await (await fetch(link.url)).arrayBuffer()).equals(PNG)).toBe(true);
    });

    it('is closed to everyone else (B2B-08)', async () => {
      const id = await chat(hotel, craft);
      const file = (await hotel.u.call('post', `/b2b/conversations/${id}/messages`).send({ files: [{ key: await putFile(hotel.u) }] }).expect(201)).body.files[0].id;
      const others = await chat(home, craft);
      for (const who of [home.u, customer, admin]) for (const path of ['', '/messages', `/files/${file}`, '/quotations', '/inquiries']) expect([403, 404]).toContain((await who.call('get', `/b2b/conversations/${id}${path}`)).status);
      await home.u.call('post', `/b2b/conversations/${id}/messages`).send({ text: 'Let me in' }).expect(404);
      await home.u.call('get', `/b2b/conversations/${others}/files/${file}`).expect(404);
    });

    it('stops new messages when a plan ends, but history stays (B2B-03)', async () => {
      const id = await chat(hotel, craft);
      await plan(craft, false);
      expect(await code(hotel.u.call('post', `/b2b/conversations/${id}/messages`).send({ text: 'Hi' }), 403)).toBe('NOT_AVAILABLE');
      expect(await code(craft.u.call('post', `/b2b/conversations/${id}/messages`).send({ text: 'Hi' }), 403)).toBe('YOUR_PLAN');
      expect(await code(craft.u.call('post', `/b2b/conversations/${id}/quotations`).send(quote()), 403)).toBe('YOUR_PLAN');
      expect((await craft.u.call('get', `/b2b/conversations/${id}`).expect(200)).body.stop).toBe('YOUR_PLAN');
      expect((await craft.u.call('get', `/b2b/conversations/${id}/messages`).expect(200)).body).toHaveLength(1);
    });

    it('blocks in both directions (B2B-09)', async () => {
      const id = await chat(hotel, craft);
      await craft.u.call('put', `/b2b/blocked/${hotel.id}`).expect(204);
      expect((await craft.u.call('get', '/b2b/blocked')).body).toMatchObject([{ business: { name: 'Gem City Hotel' } }]);
      expect(await code(hotel.u.call('post', `/b2b/conversations/${id}/messages`).send({ text: 'Hi' }), 403)).toBe('NOT_AVAILABLE');
      expect(await code(craft.u.call('post', `/b2b/conversations/${id}/messages`).send({ text: 'Hi' }), 403)).toBe('YOU_BLOCKED');
      expect((await hotel.u.call('get', '/b2b/businesses')).body.items.map((x: any) => x.name)).toEqual(['Home Weavers']);
      await hotel.u.call('get', `/b2b/businesses/${craft.id}`).expect(404);
      await craft.u.call('delete', `/b2b/blocked/${hotel.id}`).expect(204);
      await hotel.u.call('post', `/b2b/conversations/${id}/messages`).send({ text: 'Hi' }).expect(201);
    });

    it('lets staff read a chat only while they handle its report, and writes it down (B2B-08)', async () => {
      const id = await chat(hotel, craft, 'Private words');
      const support = await w.user('Ruwan', 'support'), other = await w.user('Sunil', 'support'), finance = await w.user('Fin', 'finance');
      await craft.u.call('post', `/b2b/businesses/${hotel.id}/report`).send({ reason: 'Asks for money', conversationId: id }).expect(204);
      expect(await code(craft.u.call('post', `/b2b/businesses/${hotel.id}/report`).send({ reason: 'Again' }), 409)).toBe('ALREADY_REPORTED');
      await home.u.call('post', `/b2b/businesses/${hotel.id}/report`).send({ reason: 'x', conversationId: id }).expect(404);
      const [r] = (await support.call('get', '/admin/business-reports').expect(200)).body.items;
      const read = (u: User) => u.call('get', `/admin/business-reports/${r.id}/messages`);
      expect(await code(read(support), 403)).toBe('NOT_HANDLING');
      await support.call('post', `/admin/business-reports/${r.id}/start`).expect(200);
      expect((await read(support).expect(200)).body[0].text).toBe('Private words');
      expect(await code(read(other), 403)).toBe('NOT_HANDLING');
      await read(finance).expect(403);
      await read(craft.u).expect(403);
      expect((await w.db.query(`SELECT count(*)::int AS n FROM audit_log WHERE action = 'conversation.read' AND entity_id = $1`, [id]))[0].n).toBe(1);
      await support.call('post', `/admin/business-reports/${r.id}/close`).send({ reason: 'Warned' }).expect(200);
      expect(await code(read(support), 403)).toBe('NOT_HANDLING');
    });
  });

  describe('live messages', () => {
    const sockets: Socket[] = [];
    const connect = (token?: string) => new Promise<Socket>((ok, no) => {
      const s = io(`http://127.0.0.1:${port}/chat`, { path: '/api/socket.io', auth: { token }, transports: ['websocket'], reconnection: false });
      sockets.push(s); s.once('connect', () => ok(s)); s.once('connect_error', no);
    });
    const next = (s: Socket, event: string) => new Promise<any>((ok, no) => { const t = setTimeout(() => no(new Error(`no ${event}`)), 5000); s.once(event, (d) => { clearTimeout(t); ok(d); }); });
    afterEach(() => { for (const s of sockets.splice(0)) s.disconnect(); });

    it('needs a valid login and a business', async () => {
      await expect(connect()).rejects.toThrow('LOGIN_NEEDED');
      await expect(connect(`${hotel.u.token}x`)).rejects.toThrow('LOGIN_NEEDED');
      await expect(connect(customer.token)).rejects.toThrow('LOGIN_NEEDED');
    });
    it('tells both businesses at once, and nobody else', async () => {
      const [a, b, c] = await Promise.all([connect(hotel.u.token), connect(craft.u.token), connect(home.u.token)]);
      const wrong: unknown[] = [];
      c.onAny((...x) => wrong.push(x));
      const got = Promise.all([next(a, 'message'), next(b, 'message')]);
      const id = await chat(hotel, craft, 'Secret price');
      const [x, y] = await got;
      expect(y).toEqual({ conversationId: id, seq: expect.any(Number) }); // no text
      const read = next(a, 'read');
      await craft.u.call('post', `/b2b/conversations/${id}/read`).send({ seq: x.seq }).expect(204);
      expect(await read).toEqual({ conversationId: id, by: craft.id, seq: x.seq });
      await new Promise((r) => { setTimeout(r, 200); });
      expect(wrong).toEqual([]);
    });
  });

  describe('buying requirements (B2B-18 to 24)', () => {
    const list = async (b: Biz) => (await b.u.call('get', '/b2b/opportunities').expect(200)).body.items;
    const publish = async (x = {}) => (await hotel.u.call('post', '/b2b/requirements').send(need(x)).expect(201)).body;

    it('tells good matches once, and shows possible ones without a message', async () => {
      await w.db.query(`INSERT INTO store_delivery_areas (store_id, district_id, charge, time_text) SELECT id, ${COLOMBO}, 300, 'Next day' FROM stores WHERE business_id = $1`, [home.id]);
      const r = await publish();
      expect(r).toMatchObject({ number: expect.stringMatching(/^BR-\d+$/), status: 'open', suppliersTold: null });
      await Promise.all([match(), match()]);
      await match();
      const [m, ...more] = await events(craft, 'business.opportunity');
      expect(more).toEqual([]);
      for (const part of ['A hotel (verified)', 'Reed baskets', '50 pieces, every week', 'Colombo']) expect(m.body).toContain(part);
      expect(await events(home, 'business.opportunity')).toEqual([]);
      expect(await events(standard, 'business.opportunity')).toEqual([]);
      expect(await list(craft)).toMatchObject([{ id: r.id, buyer: { name: 'Gem City Hotel' }, match: { good: true } }]);
      expect(await list(home)).toMatchObject([{ id: r.id, match: { good: false } }]);
      expect((await hotel.u.call('get', '/b2b/requirements')).body.items[0]).toMatchObject({ suppliersTold: 1, chats: [] });
      await w.db.query(`DELETE FROM store_delivery_areas a USING stores s WHERE s.id = a.store_id AND s.business_id = $1 AND a.district_id = ${COLOMBO}`, [home.id]);
      expect(await list(home)).toEqual([]);
      expect(await code(home.u.call('post', `/b2b/opportunities/${r.id}/chat`).send({}), 404)).toBe('REQUIREMENT_NOT_FOUND');
    });

    it('needs enough capacity for the month, and a place that is covered', async () => {
      await craft.u.call('post', '/b2b/offers').send(offer({ monthlyCapacity: 199 })).expect(201);
      await publish(); // 50 a week is 200 a month
      await publish({ districtId: NOWHERE });
      await match();
      expect(await events(craft, 'business.opportunity')).toEqual([]);
      expect(await list(craft)).toMatchObject([{ match: { good: false, enough: false, capacity: 199 } }]);
    });

    it('opens one chat with the requirement on top (B2B-22, B2B-23)', async () => {
      const r = await publish();
      const open = () => craft.u.call('post', `/b2b/opportunities/${r.id}/chat`).send({ text: 'We can do this' });
      const [a, b] = await Promise.all([open(), open()]);
      expect([a.status, b.status]).toEqual([200, 200]);
      expect(a.body.conversationId).toBe(b.body.conversationId);
      const id = a.body.conversationId;
      const messages = (await hotel.u.call('get', `/b2b/conversations/${id}/messages`).expect(200)).body;
      expect(messages.map((m: any) => m.kind)).toEqual(['text', 'requirement']);
      expect((await hotel.u.call('get', `/b2b/conversations/${id}`)).body).toMatchObject({ as: 'buyer', requirementId: r.id, with: { name: 'Craft House' } });
      expect((await hotel.u.call('get', '/b2b/requirements')).body.items[0].chats).toMatchObject([{ conversationId: id, business: { name: 'Craft House' } }]);
      await craft.u.call('post', `/b2b/requirements/${r.id}/close`).expect(404);
      expect((await hotel.u.call('post', `/b2b/requirements/${r.id}/close`).expect(200)).body.status).toBe('closed');
      expect(await list(craft)).toEqual([]);
      expect((await craft.u.call('get', `/b2b/requirements/${r.id}`).expect(200)).body.status).toBe('closed');
      await craft.u.call('post', `/b2b/conversations/${id}/messages`).send({ text: 'Still here' }).expect(201);
    });

    it('hides it when closed, too old, not interesting or blocked', async () => {
      const r = await publish();
      await craft.u.call('post', `/b2b/opportunities/${r.id}/not-interested`).expect(204);
      expect(await list(craft)).toEqual([]);
      const second = await publish();
      expect(await list(craft)).toHaveLength(1);
      await plan(hotel, false);
      expect(await list(craft)).toEqual([]);
      await plan(hotel);
      await hotel.u.call('put', `/b2b/blocked/${craft.id}`).expect(204);
      expect(await list(craft)).toEqual([]);
      await hotel.u.call('delete', `/b2b/blocked/${craft.id}`).expect(204);
      await w.db.query('UPDATE buying_requirements SET closes_on = $2 WHERE id = $1', [second.id, day(-1)]);
      expect(await list(craft)).toEqual([]);
      expect(await code(hotel.u.call('post', '/b2b/requirements').send(need({ closesOn: day(-1) })), 400)).toBe('CLOSING_DATE');
    });
    it('allows 10 open ones', async () => {
      for (let i = 0; i < 9; i++) await publish();
      const r = await Promise.all([1, 2].map(() => hotel.u.call('post', '/b2b/requirements').send(need())));
      expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
    });
  });

  describe('from inquiry to order (B2B-10 to 15)', () => {
    async function ordered() {
      const id = await chat(hotel, craft);
      const [q] = (await craft.u.call('post', `/b2b/conversations/${id}/quotations`).send(quote()).expect(201)).body;
      const { orderId } = (await hotel.u.call('post', `/b2b/quotations/${q.id}/accept`).expect(200)).body;
      return { id, q, orderId };
    }
    it('goes from an inquiry to one order without commission', async () => {
      const [o] = (await craft.u.call('post', '/b2b/offers').send(offer()).expect(201)).body;
      const { conversationId: id, inquiryId } = (await hotel.u.call('post', '/b2b/inquiries').send({ supplierId: craft.id, items: [{ offerId: o.id, quantity: 100, targetPrice: 950 }, { name: 'Trays', unit: 'piece', quantity: 10 }], customisation: 'Our logo', neededBy: day(30), deliveryDistrictId: COLOMBO }).expect(201)).body;
      expect((await craft.u.call('get', `/b2b/conversations/${id}/inquiries`)).body).toMatchObject([{ customisation: 'Our logo', neededBy: day(30), items: [{ name: 'Reed Basket', unit: 'piece', quantity: 100, targetPrice: '950.00' }, { name: 'Trays' }] }]);
      expect((await craft.u.call('get', `/b2b/conversations/${id}`)).body.status).toBe('new_inquiry');
      expect(await events(craft, 'business.inquiry')).toHaveLength(1);

      const send = (b: Biz, x = {}) => b.u.call('post', `/b2b/conversations/${id}/quotations`).send(quote(x));
      expect(await code(send(hotel), 403)).toBe('ONLY_SUPPLIER');
      expect(await code(send(craft, { validUntil: day(-1) }), 400)).toBe('DATE_PAST');
      const [first] = (await send(craft, { inquiryId }).expect(201)).body;
      expect(first).toMatchObject({ status: 'open', total: '102550.00', validUntil: day(5) });
      expect(await code(craft.u.call('post', `/b2b/quotations/${first.id}/accept`), 403)).toBe('ONLY_BUYER');
      await home.u.call('post', `/b2b/quotations/${first.id}/accept`).expect(404);
      await hotel.u.call('post', `/b2b/quotations/${first.id}/ask-changes`).send({ reason: 'A lower price' }).expect(200);
      const [second] = (await send(craft).expect(201)).body;
      const all = (await send(craft, { deliveryCharge: 0 }).expect(201)).body;
      expect(all.map((q: any) => q.status)).toEqual(['open', 'replaced', 'changes_asked']);
      expect(await code(hotel.u.call('post', `/b2b/quotations/${second.id}/accept`), 409)).toBe('STATUS');

      const r = await Promise.all([1, 2, 3].map(() => hotel.u.call('post', `/b2b/quotations/${all[0].id}/accept`)));
      expect(new Set(r.map((x) => `${x.status} ${x.body.orderId}`)).size).toBe(1);
      const orders = (await craft.u.call('get', '/b2b/orders?as=supplier').expect(200)).body;
      expect(orders).toMatchObject({ total: 1, items: [{ status: 'confirmed', total: '100050.00', commission: '0.00', paymentTerms: '50% advance', nextStep: 'in_production', with: { name: 'Gem City Hotel' } }] });
      expect((await craft.u.call('get', `/b2b/conversations/${id}`)).body.status).toBe('ordered');
      expect(await events(craft, 'business.quotation_accepted')).toHaveLength(1);
    });

    it('does not accept an old quotation, but it can be declined', async () => {
      const id = await chat(hotel, craft);
      const [q] = (await craft.u.call('post', `/b2b/conversations/${id}/quotations`).send(quote()).expect(201)).body;
      await w.db.query('UPDATE quotations SET valid_until = $2 WHERE id = $1', [q.id, day(-1)]);
      expect(await code(hotel.u.call('post', `/b2b/quotations/${q.id}/accept`), 409)).toBe('EXPIRED');
      expect((await hotel.u.call('get', `/b2b/conversations/${id}/quotations`)).body[0].isExpired).toBe(true);
      expect((await hotel.u.call('post', `/b2b/quotations/${q.id}/decline`).send({ reason: 'Too late' }).expect(200)).body[0]).toMatchObject({ status: 'declined', answer: 'Too late' });
    });
    it('needs both plans to accept, and leaves nothing half done', async () => {
      const id = await chat(hotel, craft);
      const [q] = (await craft.u.call('post', `/b2b/conversations/${id}/quotations`).send(quote()).expect(201)).body;
      await plan(craft, false);
      expect(await code(hotel.u.call('post', `/b2b/quotations/${q.id}/accept`), 403)).toBe('NOT_AVAILABLE');
      expect((await w.db.query('SELECT (SELECT count(*)::int FROM wholesale_orders) AS n, (SELECT status FROM quotations) AS status'))[0]).toEqual({ n: 0, status: 'open' });
    });

    it('moves one step at a time, also without a plan, and only the buyer confirms delivery', async () => {
      const { orderId } = await ordered();
      await plan(craft, false);
      const next = (b: Biz) => b.u.call('post', `/b2b/orders/${orderId}/next`);
      const done = (b: Biz) => b.u.call('post', `/b2b/orders/${orderId}/delivered`);
      expect(await code(next(hotel), 403)).toBe('ONLY_SUPPLIER');
      expect(await code(done(hotel), 409)).toBe('STATUS');
      for (const s of ['in_production', 'ready', 'dispatched']) expect((await next(craft).expect(200)).body.status).toBe(s);
      expect(await code(next(craft), 409)).toBe('STATUS');
      expect(await code(done(craft), 403)).toBe('ONLY_BUYER');
      expect((await done(hotel).expect(200)).body).toMatchObject({ status: 'delivered', canReview: true, history: [{ status: 'confirmed' }, { status: 'in_production' }, { status: 'ready' }, { status: 'dispatched' }, { status: 'delivered' }] });
      await home.u.call('get', `/b2b/orders/${orderId}`).expect(404);
      expect((await events(hotel, 'business.order_status')).map((e) => e.body)).toEqual(['New status: In production', 'New status: Ready', 'New status: Dispatched']);
    });

    it('lets both sides review once, and orders the directory by the fair score (B2B-15, REV-08, REV-09)', async () => {
      const { orderId } = await ordered();
      const review = (b: Biz, rating: number) => b.u.call('post', `/b2b/orders/${orderId}/review`).send({ rating, text: 'Good work' });
      expect(await code(review(hotel, 5), 409)).toBe('NOT_DELIVERED');
      await craft.u.call('post', `/b2b/orders/${orderId}/next`).expect(200);
      await craft.u.call('post', `/b2b/orders/${orderId}/next`).expect(200);
      await hotel.u.call('post', `/b2b/orders/${orderId}/delivered`).expect(200); // the buyer collected it
      const names = async () => (await hotel.u.call('get', '/b2b/businesses')).body.items.map((x: any) => x.name);
      const r = await Promise.all([review(hotel, 2), review(hotel, 2)]);
      expect(r.filter((x) => x.status === 204)).toHaveLength(1);
      expect(r.find((x) => x.status !== 204)!.status).toBe(409);
      expect(await names()).toEqual(['Home Weavers', 'Craft House']);
      await w.db.query('UPDATE business_reviews SET rating = 5');
      expect(await names()).toEqual(['Craft House', 'Home Weavers']);
      await review(craft, 4).expect(204);
      const [mine] = (await craft.u.call('get', `/b2b/businesses/${craft.id}/reviews`).expect(200)).body.items;
      expect(mine).toMatchObject({ rating: 5, by: { name: 'Gem City Hotel', type: 'hotel' } });
      await hotel.u.call('post', `/b2b/reviews/${mine.id}/reply`).send({ text: 'x' }).expect(404);
      await craft.u.call('post', `/b2b/reviews/${mine.id}/reply`).send({ text: 'Thank you' }).expect(204);
      expect(await code(craft.u.call('post', `/b2b/reviews/${mine.id}/reply`).send({ text: 'Again' }), 409)).toBe('ALREADY_REPLIED');
      expect((await w.http().get('/api/products').expect(200)).body.items[0]).toMatchObject({ rating: { average: null, count: 0 } }); // customers never see it

      // An administrator sees them on the same page as customer reviews (REV-06).
      const visitor = await w.user('Visitor');
      const report = (u: User) => u.call('post', `/reviews/business/${mine.id}/report`).send({ reason: 'Not fair' });
      await report(visitor).expect(404); // only businesses can read it
      await report(craft.u).expect(204);
      const list = async (q: string) => (await admin.call('get', `/admin/reviews?${q}`).expect(200)).body.items;
      expect(await list('kind=business&state=reported')).toMatchObject([{ id: mine.id, about: 'Craft House', writer: 'Gem City Hotel', reports: [{ reason: 'Not fair' }] }]);
      expect(await list('kind=customer')).toEqual([]);
      await admin.call('post', `/admin/reviews/business/${mine.id}/hide`).send({ reason: 'Bad words' }).expect(204);
      await admin.call('post', `/admin/reviews/business/${mine.id}/hide`).send({ reason: 'Bad words' }).expect(409);
      expect((await craft.u.call('get', `/b2b/businesses/${craft.id}/reviews`)).body.items).toEqual([]);
      expect(await names()).toEqual(['Home Weavers', 'Craft House'].sort()); // no visible stars, so by name
      expect((await events(hotel, 'review.hidden'))[0].body).toBe('Craft House\nReason: Bad words');
      await report(craft.u).expect(404);
      await admin.call('post', `/admin/reviews/business/${mine.id}/show`).send({ reason: 'It was fine' }).expect(204);
      expect(await list('kind=business&state=hidden')).toEqual([]);
    });
  });
});
