import { createHash, randomUUID } from 'node:crypto';
import { CheckoutService } from '../src/modules/checkout/services/checkout.service.js';
import { OrderClockService } from '../src/modules/orders/services/order-clock.service.js';
import { PlanEndsService } from '../src/modules/products/services/plan-ends.service.js';
import { LedgerService } from '../src/modules/settlements/services/ledger.service.js';
import { start, type World, putFile, withFile } from './helpers.js';
import { shopKit, type User } from './shop.js';

const RATNAPURA = 7;
const md5 = (s: string) => createHash('md5').update(s).digest('hex').toUpperCase();

/** Answers in the place of PayHere. */
const payhere = { payments: new Map<string, any[]>(), refunds: [] as any[], refundAnswer: 'ok' as 'ok' | 'no' | 'silent', down: false, asked: 0 };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const realFetch = globalThis.fetch;
async function fakeFetch(input: any, init: any = {}) {
  const url = new URL(String(input));
  if (url.hostname !== 'sandbox.payhere.lk') return realFetch(input, init);
  if (payhere.down) throw new Error('network down');
  if (url.pathname.endsWith('/oauth/token')) return json({ access_token: 'T', expires_in: 599 });
  expect(init.headers.Authorization).toBe('Bearer T');
  if (url.pathname.endsWith('/payment/search')) { payhere.asked++; const d = payhere.payments.get(url.searchParams.get('order_id')!); return json(d ? { status: 1, msg: 'ok', data: d } : { status: -1, msg: 'No payments found', data: null }); }
  if (url.pathname.endsWith('/payment/refund')) {
    payhere.refunds.push(JSON.parse(init.body));
    if (payhere.refundAnswer === 'silent') throw new Error('timeout');
    return json(payhere.refundAnswer === 'ok' ? { status: 1, msg: 'ok', data: 99000 + payhere.refunds.length } : { status: -1, msg: 'Not enough balance', data: null });
  }
  return json({}, 404);
}

describe('Payments, refunds and payouts (PAY, SET, SUB)', () => {
  let w: World, kit: Awaited<ReturnType<typeof shopKit>>, admin: User, finance: User, nimal: User, craft: User, home: User, craftStore: string, homeStore: string, address: string;
  let n = 320_000_000;
  const products = new Map<User, string>();

  beforeAll(async () => {
    vi.stubGlobal('fetch', fakeFetch);
    w = await start();
    kit = await shopKit(w);
    admin = kit.admin;
    finance = await w.user('Finance', 'finance');
    ({ seller: craft } = await kit.newSeller('Craft House'));
    ({ seller: home } = await kit.newSeller('Home Kitchen'));
    craftStore = (await craft.call('get', '/seller/store')).body.id;
    homeStore = (await home.call('get', '/seller/store')).body.id;
    for (const s of [craft, home]) await s.call('put', '/seller/delivery').send({ own: { enabled: true, areas: [{ districtId: RATNAPURA, charge: 200, time: 'Next day' }] }, courier: { enabled: false, courierIds: [] }, pickup: { enabled: true } }).expect(200);
    nimal = await w.user('Nimal Silva');
    address = (await nimal.call('post', '/me/addresses').send({ label: 'Home', receiverName: 'Secret Receiver', phone: '0771234567', line: '12 Main Street', town: 'Town', districtId: RATNAPURA }).expect(201)).body[0].id;
  }, 60_000);
  afterAll(async () => { vi.unstubAllGlobals(); await w.app.close(); });
  beforeEach(async () => { await w.redis.flushdb(); await w.db.query('DELETE FROM cart_items'); Object.assign(payhere, { refunds: [], refundAnswer: 'ok', down: false }); });

  /** One product for each shop, because the plan allows only 10. */
  async function product(s: User, price: number) {
    if (!products.has(s)) products.set(s, (await kit.live({ price, variants: [{ stock: 500 }] }, s)).variants[0].id);
    return products.get(s)!;
  }
  /** Rs. 1,000 at Craft House and Rs. 6,000 at Home Kitchen, each with Rs. 200 delivery. */
  async function order(paymentMethod = 'card', both = true) {
    const items = [[craft, 1000], ...(both ? [[home, 6000]] : [])] as [User, number][];
    for (const [s, price] of items) await nimal.call('put', `/me/cart/items/${await product(s, price)}`).send({ quantity: 1 }).expect(204);
    const q = (await nimal.call('post', '/me/cart/quote').send({ districtId: RATNAPURA }).expect(200)).body;
    return (await nimal.call('post', '/me/orders').send({ requestKey: randomUUID(), version: q.version, paymentMethod, addressId: address }).expect(201)).body;
  }
  const pay = (o: any, method = 'card', x = {}) => nimal.call('post', `/me/orders/${o.number}/pay`).send({ method, phone: '0771234567', ...x });
  const see = async (o: any) => (await nimal.call('get', `/me/orders/${o.number}`).expect(200)).body;
  function message(reference: string, amount: string, x: any = {}) {
    const m: any = { merchant_id: '1210000', order_id: reference, payment_id: String(++n), payhere_amount: amount, payhere_currency: 'LKR', status_code: '2', method: 'VISA', card_holder_name: 'N SILVA', card_no: '************1292', ...x };
    return { md5sig: md5(m.merchant_id + m.order_id + m.payhere_amount + m.payhere_currency + m.status_code + md5('test-secret')), ...m, ...(x.md5sig && { md5sig: x.md5sig }) };
  }
  const tell = (m: object) => w.http().post('/api/payhere/notify').type('form').send(m);
  async function paidOrder(both = true, fee: string | null = '270.60') {
    const o = await order('card', both);
    const p = (await pay(o).expect(200)).body;
    const m = message(p.reference, p.amount);
    await tell(m).expect(200);
    if (fee) await w.db.query('UPDATE payments SET gateway_fee = $2 WHERE reference = $1', [p.reference, fee]);
    return { o: await see(o), reference: p.reference as string, m };
  }
  const row = async (reference: string) => (await w.db.query('SELECT * FROM payments WHERE reference = $1', [reference]))[0];
  const refundsOf = (orderId: string) => w.db.query('SELECT r.* FROM refunds r JOIN payments p ON p.id = r.payment_id WHERE p.order_id = $1 ORDER BY r.number', [orderId]);
  const act = (u: User, id: string, what: string, body: object = {}) => u.call('post', `/seller/orders/${id}/${what}`).send(body);
  const parcel = (o: any, store: string) => o.parcels.find((p: any) => p.store.id === store);
  async function deliver(u: User, id: string) {
    await act(u, id, 'accept').expect(200);
    await act(u, id, 'send').expect(200);
    await u.call('post', `/seller/orders/${id}/delivered`).send({ fileKey: await putFile(u) }).expect(200);
  }
  const clock = () => w.app.get(OrderClockService).run();
  async function returnOver(id: string) { await w.db.query(`UPDATE suborders SET return_until = now() - interval '2 seconds' WHERE id = $1`, [id]); await clock(); }
  const balance = async (u: User) => { const b = (await u.call('get', '/seller/balance').expect(200)).body; return [b.pending, b.available]; };
  const events = async (u: User) => (await u.call('get', '/me/notifications?size=100')).body.items.map((x: any) => x.event);

  it('makes a signed form for PayHere, without the address of the receiver (PAY-01, PAY-08)', async () => {
    expect((await w.http().get('/api/payment-methods').expect(200)).body).toEqual({ card: true, lankaqr: true, bank: true });
    const o = await order();
    const p = (await pay(o).expect(200)).body;
    expect(p).toMatchObject({ amount: '7400.00', form: { url: 'https://sandbox.payhere.lk/pay/checkout', fields: { merchant_id: '1210000', amount: '7400.00', currency: 'LKR', order_id: p.reference, first_name: 'Nimal', last_name: 'Silva', phone: '+94771234567', notify_url: 'https://api.example.lk/api/payhere/notify' } } });
    expect(p.form.fields.hash).toBe(md5('1210000' + p.reference + '7400.00' + 'LKR' + md5('test-secret')));
    expect(JSON.stringify(p)).not.toMatch(/Secret Receiver|Main Street|test-secret/);
    expect((await pay(o).expect(200)).body.reference).toBe(p.reference);
    expect((await nimal.call('post', `/me/orders/${o.number}/pay`).send({ method: 'card' }).expect(400)).body.code).toBe('PHONE_NEEDED');
    await pay(o, 'cash').expect(400);
    expect((await pay(o, 'card', { language: 'si' }).expect(200)).body.form.fields.return_url).toMatch(new RegExp(`/si/order-success/${o.number}$`));
    // Looking at the bank account does not change how the order is paid.
    expect((await nimal.call('get', `/me/orders/${o.number}/bank-account`).expect(200)).body).toMatchObject({ amount: o.total, writeOnTransfer: o.number, bankAccount: { accountNumber: '1000200030' } });
    expect((await nimal.call('get', `/me/orders/${o.number}`)).body.payment.method).toBe('card');
    await craft.call('get', `/me/orders/${o.number}/bank-account`).expect(404);
    await craft.call('post', `/me/orders/${o.number}/pay`).send({ method: 'card', phone: '0771234567' }).expect(404);
    await w.http().post(`/api/me/orders/${o.number}/pay`).send({ method: 'card' }).expect(401);
  });

  it('believes only real messages, and uses each one once (PAY-02, PAY-03)', async () => {
    const o = await order();
    const { reference, amount } = (await pay(o).expect(200)).body;
    const good = message(reference, amount);
    for (const bad of [{ ...good, md5sig: undefined }, { ...good, md5sig: 'A'.repeat(32) }, { ...good, payhere_amount: '1.00' }, { ...good, status_code: '2 ' }, { ...good, order_id: 'PAY-1' }, message(reference, amount, { merchant_id: '999' }), {}]) await tell(bad).expect(403);
    expect((await see(o)).payment.status).toBe('waiting');
    // Opening the success page pays nothing.
    expect((await row(reference)).status).toBe('waiting');
    await tell(message('PAY-0', amount)).expect(200);
    const all = await Promise.all(Array.from({ length: 6 }, () => tell(good)));
    expect(all.map((r) => r.status)).toEqual([200, 200, 200, 200, 200, 200]);
    expect((await see(o)).payment.status).toBe('paid');
    expect((await w.db.query('SELECT m.payload FROM payment_messages m JOIN payments p ON p.id = m.payment_id WHERE p.reference = $1', [reference])).map((x: any) => Object.keys(x.payload).filter((k) => k.startsWith('card')))).toEqual([[]]);
    expect(await refundsOf(o.id)).toEqual([]);
    expect((await events(nimal)).filter((e: string) => e === 'order.paid')).toHaveLength(1);
    expect((await pay(o).expect(409)).body.code).toBe('ALREADY_PAID');
  });

  it('does not accept a wrong amount or another currency', async () => {
    for (const x of [{ payhere_amount: '74.00' }, { payhere_currency: 'USD' }]) {
      const o = await order();
      const { reference, amount } = (await pay(o)).body;
      await tell(message(reference, amount, x)).expect(200);
      expect((await row(reference)).status).toBe('mismatch');
      expect((await see(o)).payment.status).toBe('waiting');
      await nimal.call('post', `/me/orders/${o.number}/cancel`).expect(200);
    }
    expect(await events(finance)).toContain('finance.alert');
  });

  it('lets the customer try again, and change the method (PAY-04)', async () => {
    const o = await order();
    const a = (await pay(o)).body;
    await tell(message(a.reference, a.amount, { status_code: '0' })).expect(200);
    await tell(message(a.reference, a.amount, { status_code: '-2' })).expect(200);
    expect(await row(a.reference)).toMatchObject({ status: 'failed' });
    expect(await events(nimal)).toContain('payment.failed');
    const bank = (await pay(o, 'bank').expect(200)).body;
    expect(bank).toMatchObject({ bankAccount: { accountNumber: '1000200030' }, writeOnTransfer: o.number });
    const minutes = (d: string) => Math.round((Date.parse(d) - Date.now()) / 60_000);
    expect(minutes(bank.payBefore)).toBeGreaterThan(1430);
    const qr = (await pay(o, 'lankaqr').expect(200)).body;
    expect(minutes(qr.payBefore)).toBeLessThanOrEqual(30);
    await tell(message(qr.reference, qr.amount, { method: 'LANKAQR' })).expect(200);
    expect(await see(o)).toMatchObject({ payment: { status: 'paid', method: 'lankaqr' } });
    // The first try worked after all. That money goes back.
    await tell(message(a.reference, a.amount)).expect(200);
    expect(await refundsOf(o.id)).toMatchObject([{ amount: a.amount, reason: 'TWICE', status: 'requested', suborder_id: null }]);
    // And a second payment with the same form.
    await tell(message(qr.reference, qr.amount)).expect(200);
    expect(await refundsOf(o.id)).toHaveLength(2);
  });

  it('opens a refund when the money comes too late (PAY-05)', async () => {
    const o = await order();
    const { reference, amount } = (await pay(o)).body;
    await w.db.query(`UPDATE orders SET pay_before = now() - interval '2 seconds' WHERE id = $1`, [o.id]);
    expect((await pay(o).expect(409)).body.code).toBe('TOO_LATE');
    await Promise.all([clock(), clock()]);
    await tell(message(reference, amount)).expect(200);
    expect((await see(o)).payment.status).toBe('cancelled');
    expect(await refundsOf(o.id)).toMatchObject([{ amount, reason: 'LATE', method: 'payhere' }]);
    expect((await pay(o).expect(409)).body.code).toBe('ORDER_CANCELLED');
    // Paying and cancelling at the same moment: the money is never lost.
    for (let i = 0; i < 4; i++) {
      const x = await order('card', false);
      const p = (await pay(x)).body;
      await Promise.all([tell(message(p.reference, p.amount)).expect(200), nimal.call('post', `/me/orders/${x.number}/cancel`)]);
      const now = await see(x);
      expect([now.payment.status, (await refundsOf(x.id)).length]).toEqual(now.payment.status === 'paid' ? ['paid', 0] : ['cancelled', 1]);
    }
  });

  it('checks bank slips, and takes each bank reference only once (PAY-06)', async () => {
    const upload = (o: any, u = nimal) => withFile(u, (fileKey) => u.call('post', `/me/orders/${o.number}/slip`).send({ fileKey }));
    const slipOf = async (o: any) => (await finance.call('get', '/admin/slips?status=waiting&size=100').expect(200)).body.items.find((s: any) => s.orderNumber === o.number);
    const [a, b] = [await order('bank'), await order('bank')];
    await nimal.call('post', `/me/orders/${a.number}/slip`).send({ fileKey: await putFile(nimal, Buffer.from('<html>')) }).expect(400);
    await upload(a, craft).expect(404);
    const twice = await Promise.all([upload(a), upload(a)]);
    expect(twice.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await see(a)).payment.status).toBe('checking');
    await w.db.query(`UPDATE orders SET created_at = now() - interval '3 days' WHERE id = $1`, [a.id]);
    await clock();
    expect((await see(a)).payment.status).toBe('checking');
    const s = await slipOf(a);
    expect(s).toMatchObject({ customer: { name: expect.any(String) }, orderCancelled: false, reviewer: null });
    expect(s.fileKey).toBeUndefined();
    await admin.call('get', '/admin/slips').expect(403);
    await nimal.call('post', `/admin/slips/${s.id}/approve`).send({ bankReference: 'BOC1' }).expect(403);
    const link = (await finance.call('get', `/admin/slips/${s.id}/file`).expect(200)).body.url;
    expect((await fetch(link)).status).toBe(200);
    expect((await fetch(link.split('?')[0])).status).not.toBe(200);
    await finance.call('post', `/admin/slips/${s.id}/reject`).send({}).expect(400);
    await finance.call('post', `/admin/slips/${s.id}/reject`).send({ reason: 'The photo is not clear' }).expect(200);
    expect(Date.parse((await see(a)).payment.payBefore)).toBeGreaterThan(Date.now() + 23 * 3_600_000);
    expect(await events(nimal)).toContain('payment.slip_rejected');
    await upload(a).expect(200);
    const both = await Promise.all([0, 0].map(async () => finance.call('post', `/admin/slips/${(await slipOf(a)).id}/approve`).send({ bankReference: 'BOC 123-456' })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await see(a)).payment.status).toBe('paid');
    await upload(b).expect(200);
    expect((await finance.call('post', `/admin/slips/${(await slipOf(b)).id}/approve`).send({ bankReference: 'boc123456' }).expect(409)).body.code).toBe('REFERENCE_USED');
    // The customer cancels while finance checks. The money still goes back.
    await nimal.call('post', `/me/orders/${b.number}/cancel`).expect(200);
    expect((await slipOf(b)).orderCancelled).toBe(true);
    await finance.call('post', `/admin/slips/${(await slipOf(b)).id}/approve`).send({ bankReference: 'BOC999' }).expect(200);
    const [last] = (await finance.call('get', '/admin/slips?status=approved').expect(200)).body.items;
    expect(last).toMatchObject({ orderNumber: b.number, bankReference: 'BOC999', reviewer: expect.any(String) });
    const [r] = await refundsOf(b.id);
    expect(r).toMatchObject({ method: 'bank', status: 'account_needed', reason: 'LATE', amount: '7400.00' });

    await finance.call('post', `/admin/refunds/${r.id}/approve`).expect(409);
    const account = { bank: 'BOC', branch: 'R', accountName: 'Nimal', accountNumber: '1234 5678' };
    await craft.call('put', `/me/refunds/${r.id}/bank-account`).send(account).expect(404);
    await nimal.call('put', `/me/refunds/${r.id}/bank-account`).send(account).expect(200);
    await finance.call('post', `/admin/refunds/${r.id}/paid`).send({ bankReference: 'OUT1234' }).expect(409);
    const row = async (status: string) => (await finance.call('get', `/admin/refunds?status=${status}&size=100`).expect(200)).body;
    const todo = await row('requested');
    expect(todo.counts.requested).toBeGreaterThan(0);
    expect(todo.items.find((x: any) => x.id === r.id)).toMatchObject({ orderNumber: b.number, parcelNumber: null, customer: { name: expect.any(String) }, bankAccount: { accountNumber: '12345678' } });
    await finance.call('post', `/admin/refunds/${r.id}/use-bank`).expect(409);
    await finance.call('post', `/admin/refunds/${r.id}/approve`).expect(200);
    // The money is on its way, so the buyer cannot change the account. When the bank refuses it, the buyer gives another one.
    await nimal.call('put', `/me/refunds/${r.id}/bank-account`).send(account).expect(409);
    await finance.call('post', `/admin/refunds/${r.id}/failed`).send({ reason: 'No such account' }).expect(200);
    expect((await finance.call('post', `/admin/refunds/${r.id}/use-bank`).expect(200)).body).toMatchObject({ status: 'account_needed', bankAccount: null, problem: null });
    await nimal.call('put', `/me/refunds/${r.id}/bank-account`).send(account).expect(200);
    await finance.call('post', `/admin/refunds/${r.id}/approve`).expect(200);
    await finance.call('post', `/admin/refunds/${r.id}/paid`).send({ bankReference: 'OUT1234' }).expect(200);
    expect((await nimal.call('get', '/me/refunds')).body.find((x: any) => x.id === r.id)).toMatchObject({ status: 'paid', last4: '5678', orderId: expect.any(String) });
    expect(payhere.refunds).toEqual([]);
  });

  it('gives money back with PayHere, and never twice (RET-05, 4.4)', async () => {
    const { o } = await paidOrder();
    await act(craft, parcel(o, craftStore).id, 'reject', { reason: 'Broken' }).expect(200);
    await nimal.call('post', `/me/orders/${o.number}/parcels/${parcel(o, homeStore).id}/cancel`).send({ reason: 'x' }).expect(200);
    const [a, b] = await refundsOf(o.id);
    expect([a.amount, b.amount]).toEqual(['1200.00', '6200.00']);
    await admin.call('post', `/admin/refunds/${a.id}/approve`).expect(403);
    const res = await Promise.all([1, 2, 3].map(() => finance.call('post', `/admin/refunds/${a.id}/approve`)));
    expect(res.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(payhere.refunds).toHaveLength(1);
    expect(payhere.refunds[0]).toMatchObject({ amount: '1200.00', payment_id: expect.any(String) });
    expect((await refundsOf(o.id))[0]).toMatchObject({ status: 'paid', reference: '99001' });
    expect(await events(nimal)).toContain('refund.paid');

    // PayHere says no: finance can try again.
    payhere.refundAnswer = 'no';
    expect((await finance.call('post', `/admin/refunds/${b.id}/approve`).expect(200)).body).toMatchObject({ status: 'failed', problem: 'Not enough balance' });
    // PayHere does not answer: nobody can send it again before looking.
    payhere.refundAnswer = 'silent';
    expect((await finance.call('post', `/admin/refunds/${b.id}/approve`).expect(200)).body).toMatchObject({ status: 'processing', problem: expect.stringContaining('PayHere portal') });
    await finance.call('post', `/admin/refunds/${b.id}/approve`).expect(409);
    expect(JSON.stringify((await nimal.call('get', '/me/refunds')).body)).not.toContain('portal');
    await finance.call('post', `/admin/refunds/${b.id}/failed`).send({ reason: 'Not in the portal' }).expect(200);
    expect((await finance.call('post', `/admin/refunds/${b.id}/use-bank`).expect(200)).body).toMatchObject({ method: 'bank', status: 'account_needed' });
    // Never more than the payment (RET-03).
    await expect(w.app.get((await import('../src/modules/payments/services/refunds.service.js')).RefundsService).openForOrder(o.id, a.suborder_id, '0.01', 'x')).rejects.toThrow('higher');
  });

  it('counts the seller money, and frees it after the return time when the fee is known (4.4, D3, SET-01, SET-03, SET-08)', async () => {
    const before = [await balance(craft), await balance(home)];
    const { o, reference } = await paidOrder(true, null);
    const [c, h] = [parcel(o, craftStore), parcel(o, homeStore)];
    expect(await balance(craft)).toEqual(before[0]);
    await deliver(craft, c.id);
    await deliver(home, h.id);
    // 1000 + 200 - 8%, and 6000 + 200 - 5%. The fee is not known yet.
    expect(await balance(craft)).toEqual(['1120.00', '0.00']);
    expect(await balance(home)).toEqual(['5900.00', '0.00']);
    await returnOver(c.id);
    expect(await balance(craft)).toEqual(['1120.00', '0.00']);

    const m = { payment_id: (await row(reference)).gateway_ref, order_id: reference, status: 'RECEIVED', currency: 'LKR', amount: 7400, amount_detail: { gross: 7400, fee: 244.21, net: 7155.79 }, payment_method: { method: 'VISA' } };
    payhere.payments.set(reference, [m]);
    await w.db.query(`UPDATE payments SET created_at = now() - interval '5 minutes', checked_at = NULL WHERE reference = $1`, [reference]);
    await w.app.get(CheckoutService).askGateway();
    expect((await row(reference)).gateway_fee).toBe('244.21');
    await Promise.all([w.app.get(LedgerService).releaseAll(), w.app.get(LedgerService).releaseAll()]);
    await returnOver(h.id);
    // 244.21 x 1200 / 7400 = 39.60, and the rest 204.61.
    expect(await balance(craft)).toEqual(['0.00', '1080.40']);
    expect(await balance(home)).toEqual(['0.00', '5695.39']);
    const st = (await craft.call('get', '/seller/statement').expect(200)).body;
    expect(st.items.map((x: any) => [x.type, x.amount, x.state]).sort()).toEqual([['commission', '-80.00', 'available'], ['delivery', '200.00', 'available'], ['fee', '-39.60', 'available'], ['sale', '1000.00', 'available']]);
    expect(st.items[0].reference).toBe(c.number);
    expect((await craft.call('get', '/seller/statement?to=2020-01-01')).body).toMatchObject({ items: [], total: 0 });
    const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
    expect((await craft.call('get', `/seller/statement?from=${today}&to=${today}`)).body.total).toBe(4);
    await finance.call('put', `/admin/payments/${(await row(reference)).id}/fee`).send({ fee: 1 }).expect(409);
    // The statement never changes (SET-04).
    for (const sql of ['UPDATE ledger_entries SET amount = 1', 'DELETE FROM ledger_entries', 'TRUNCATE ledger_entries']) await expect(w.db.query(sql)).rejects.toThrow('never changes');
  });

  it('pays the delivery charge after failed deliveries', async () => {
    const [, was] = await balance(craft);
    const { o } = await paidOrder(true, '74.00');
    const c = parcel(o, craftStore);
    await act(craft, c.id, 'accept').expect(200);
    for (let i = 0; i < 2; i++) { await act(craft, c.id, 'send').expect(200); await act(craft, c.id, 'failed', { reason: 'Nobody' }).expect(200); }
    await act(craft, c.id, 'cancel', { reason: 'Nobody home' }).expect(200);
    expect(await refundsOf(o.id)).toMatchObject([{ amount: '1000.00' }]);
    // Rs. 200, minus 1% of 200.
    expect(Number((await balance(craft))[1]) - Number(was)).toBeCloseTo(198, 5);
  });

  it('keeps the money when the bank takes it back from ApePola', async () => {
    const { o, reference, m } = await paidOrder(false);
    const c = parcel(o, craftStore);
    await deliver(craft, c.id);
    const [pending, available] = await balance(craft);
    await tell(message(reference, m.payhere_amount, { payment_id: m.payment_id, status_code: '-3' })).expect(200);
    expect((await row(reference)).status).toBe('charged_back');
    await returnOver(c.id);
    // Delivered before, so the fee is already in the statement. The money does not become free.
    await w.app.get(LedgerService).releaseAll();
    expect(await balance(craft)).toEqual([pending, available]);
  });

  it('finds a payment whose message got lost', async () => {
    const o = await order();
    const { reference } = (await pay(o)).body;
    await w.db.query(`UPDATE payments SET created_at = now() - interval '5 minutes' WHERE reference = $1`, [reference]);
    payhere.down = true;
    await w.app.get(CheckoutService).askGateway();
    expect((await see(o)).payment.status).toBe('waiting');
    payhere.down = false;
    payhere.payments.set(reference, [{ payment_id: ++n, order_id: reference, status: 'RECEIVED', currency: 'LKR', amount: 7400, amount_detail: { gross: 7400, fee: 244.2 }, payment_method: { method: 'VISA' } }]);
    const asked = payhere.asked;
    await w.app.get(CheckoutService).askGateway();
    expect(payhere.asked).toBe(asked); // not again so soon
    await w.db.query(`UPDATE payments SET checked_at = now() - interval '10 minutes' WHERE reference = $1`, [reference]);
    await Promise.all([w.app.get(CheckoutService).askGateway(), w.app.get(CheckoutService).askGateway()]);
    expect((await see(o)).payment.status).toBe('paid');
    // The message comes after all: nothing happens twice.
    await tell(message(reference, '7400.00', { payment_id: String(n) })).expect(200);
    expect(await refundsOf(o.id)).toEqual([]);
  });

  it('pays sellers, and never uses the same money twice (D3, SET-05, SET-06)', async () => {
    const [, have] = await balance(home);
    expect(have).toBe('5695.39');
    const ask = (amount: number, u = home) => u.call('post', '/seller/payouts').send({ amount });
    await ask(999.99).expect(400);
    expect((await ask(1000).expect(409)).body.code).toBe('NO_BANK_ACCOUNT');
    for (const a of (await finance.call('get', '/admin/bank-accounts?size=100').expect(200)).body.items) await finance.call('post', `/admin/bank-accounts/${a.id}/approve`).expect(200);
    expect((await ask(5695.4).expect(409)).body).toMatchObject({ code: 'NOT_ENOUGH_MONEY', available: '5695.39' });
    const two = await Promise.all([ask(4000), ask(4000), ask(4000)]);
    expect(two.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await balance(home)).toEqual(['0.00', '1695.39']);
    await admin.call('get', '/admin/payouts').expect(403);
    const mine = async () => (await finance.call('get', '/admin/payouts?size=100').expect(200)).body.items.filter((p: any) => p.storeId === homeStore);
    const [first] = await mine();
    expect(first).toMatchObject({ shop: 'Home Kitchen', amount: '4000.00', status: 'requested', account: { accountNumber: '12345678' } });
    const go = (id: string, what: string, body = {}) => finance.call('post', `/admin/payouts/${id}/${what}`).send(body);
    await go(first.id, 'paid', { bankReference: 'TRF100' }).expect(409);
    await go(first.id, 'reject', {}).expect(400);
    const rejects = await Promise.all([go(first.id, 'reject', { reason: 'Wrong account name' }), go(first.id, 'reject', { reason: 'Wrong account name' })]);
    expect(rejects.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await balance(home)).toEqual(['0.00', '5695.39']);
    await ask(5695.39).expect(201);
    const second = (await mine()).find((p: any) => p.status === 'requested');
    await go(second.id, 'start').expect(200);
    await go(second.id, 'paid', { bankReference: 'TRF-100' }).expect(200);
    await go(second.id, 'reject', { reason: 'x' }).expect(409);
    expect((await home.call('get', '/seller/balance')).body).toMatchObject({ onTheWay: '0.00', paidOut: '5695.39', smallestPayout: '1000.00' });
    const paid = (await finance.call('get', '/admin/payouts?status=paid').expect(200)).body;
    expect(paid.items[0]).toMatchObject({ id: second.id, handler: expect.any(String), account: { isActive: true } });
    expect(paid.counts).toMatchObject({ paid: 1, rejected: 1 });
    expect(await balance(home)).toEqual(['0.00', '0.00']);
    const seen = (await home.call('get', '/seller/payouts').expect(200)).body.items;
    expect(seen[0]).toMatchObject({ status: 'paid', bankReference: 'TRF100', account: { last4: '5678' } });
    expect(await events(home)).toEqual(expect.arrayContaining(['payout.paid', 'payout.rejected']));
    // Someone from finance with a shop cannot pay themself.
    const { RolesService } = await import('../src/modules/roles/services/roles.service.js');
    await ask(1000, craft).expect(201);
    await w.app.get(RolesService).change(null, craft.id, 'finance' as never, true);
    const own = (await finance.call('get', '/admin/payouts?status=requested')).body.items.find((p: any) => p.storeId === craftStore);
    expect((await craft.call('post', `/admin/payouts/${own.id}/start`).expect(403)).body.code).toBe('OWN_PAYOUT');
    // One bank transfer pays one payout.
    await go(own.id, 'start').expect(200);
    expect((await go(own.id, 'paid', { bankReference: 'trf 100' }).expect(409)).body.code).toBe('REFERENCE_USED');
    expect((await craft.call('get', '/seller/balance')).body.onTheWay).toBe('1000.00');
    await nimal.call('get', '/seller/balance').expect(404);
    // Every balance is exactly the sum of its lines, and never below zero.
    expect(await w.db.query('SELECT store_id FROM ledger_entries GROUP BY store_id HAVING sum(amount) < 0')).toEqual([]);
  });

  it('changes the commission for new orders only (SET-02)', async () => {
    const old = await order('card', false);
    const set = (body: object, path = '', m: 'put' | 'post' = 'put') => admin.call(m, `/admin/commission-rates${path}`).send(body);
    await craft.call('get', '/admin/commission-rates').expect(403);
    await set({ orderLimit: 5000, rateUpToLimit: 51, rateAboveLimit: 5 }).expect(400);
    const all = (await set({ orderLimit: 5000, rateUpToLimit: 9, rateAboveLimit: 5 }).expect(200)).body;
    expect(all.normal).toMatchObject({ rateUpToLimit: '9.00' });
    const rate = async (o: any) => (await w.db.query('SELECT commission_rate FROM suborders WHERE order_id = $1', [o.id]))[0].commission_rate;
    expect([await rate(old), await rate(await order('card', false))]).toEqual(['8.00', '9.00']);
    await set({ storeId: craftStore, endsAt: '2020-01-01', orderLimit: 5000, rateUpToLimit: 3, rateAboveLimit: 2 }, '/special', 'post').expect(400);
    await set({ storeId: craftStore, endsAt: new Date(Date.now() + 86_400_000), orderLimit: 5000, rateUpToLimit: 3, rateAboveLimit: 2 }, '/special', 'post').expect(201);
    expect(await rate(await order('card', false))).toBe('3.00');
    expect((await admin.call('delete', `/admin/commission-rates/special/${craftStore}`).expect(200)).body.special).toEqual([]);
    expect(await rate(await order('card', false))).toBe('9.00');
    await set({ orderLimit: 5000, rateUpToLimit: 8, rateAboveLimit: 5 }).expect(200);
  });

  it('sells the Business plan, and goes back to Standard with the best sellers (SUB-02, SUB-04, SUB-05, D15)', async () => {
    const { seller, businessId } = await kit.newSeller('Growing Shop');
    const plan = () => seller.call('post', '/seller/plan/pay').send({ phone: '0771234567' });
    const now = async () => (await seller.call('get', '/seller/application')).body.plan;
    const limit = async () => (await seller.call('get', '/seller/products')).body.limit;
    await nimal.call('post', '/seller/plan/pay').send({ phone: '0771234567' }).expect(404);
    await craft.call('put', '/admin/plans/business').send({ monthlyPrice: 1 }).expect(403);
    await admin.call('put', '/admin/plans/business').send({ monthlyPrice: 2500 }).expect(200);
    const p = (await plan().expect(200)).body;
    expect(p).toMatchObject({ amount: '2500.00', form: { fields: { items: 'ApePola Business plan, 1 month' } } });
    await admin.call('put', '/admin/plans/business').send({ monthlyPrice: 2000 }).expect(200);
    expect(await limit()).toBe(10);
    const m = message(p.reference, p.amount);
    await Promise.all([tell(m).expect(200), tell(m).expect(200)]);
    expect((await now()).name).toBe('business');
    expect(await limit()).toBe(15);
    const end = Date.parse((await now()).endsAt);
    const second = (await plan().expect(200)).body;
    expect(second.amount).toBe('2000.00');
    await tell(message(second.reference, second.amount)).expect(200);
    const [last] = await w.db.query('SELECT * FROM subscriptions WHERE business_id = $1 AND ends_at IS NOT NULL ORDER BY ends_at DESC LIMIT 1', [businessId]);
    expect([+last.starts_at, last.price_paid]).toEqual([end, '2000.00']);
    expect(Date.parse((await now()).endsAt)).toBe(+last.ends_at); // the seller sees the whole time that is paid

    const first = (await kit.live({ price: 100 }, seller)).id;
    const ids = [first];
    // 12 live products. The first two sold the most, and the oldest two the least.
    for (let i = 0; i < 11; i++) ids.push((await kit.live({ price: 100 }, seller)).id);
    for (const [i, id] of ids.entries()) await w.db.query('UPDATE products SET sold_count = $2 WHERE id = $1', [id, i]);
    const waiting = await kit.draft({}, seller);
    await seller.call('post', `/seller/products/${waiting}/submit`).expect(200);
    const run = () => w.app.get(PlanEndsService).run();
    const shift = (to: string) => w.db.query(`UPDATE subscriptions SET ends_at = ${to}, starts_at = starts_at - interval '3 months' WHERE id = $1`, [last.id]);
    await w.db.query(`UPDATE subscriptions SET ends_at = now() - interval '1 day', starts_at = now() - interval '40 days' WHERE business_id = $1 AND id <> $2 AND ends_at IS NOT NULL`, [businessId, last.id]);
    await shift(`now() + interval '2 days'`);
    await Promise.all([run(), run()]);
    expect((await events(seller)).filter((e: string) => e === 'plan.ending')).toHaveLength(1);
    expect(await events(seller)).not.toContain('plan.ended');
    await shift(`now() - interval '2 seconds'`);
    await Promise.all([run(), run()]);
    expect((await events(seller)).filter((e: string) => e === 'plan.ended')).toHaveLength(1);
    expect(await limit()).toBe(10);
    const live = (await w.db.query(`SELECT id FROM products WHERE store_id = (SELECT store_id FROM products WHERE id = $1) AND status = 'live' ORDER BY sold_count`, [first])).map((x: any) => x.id);
    expect(live).toEqual(ids.slice(2));
    expect((await seller.call('get', `/seller/products/${waiting}`)).body.status).toBe('draft');
    // The seller chooses another one.
    await seller.call('post', `/seller/products/${first}/show`).expect(403);
    await seller.call('post', `/seller/products/${ids[5]}/hide`).expect(200);
    await seller.call('post', `/seller/products/${first}/show`).expect(200);
  }, 60_000);
});
