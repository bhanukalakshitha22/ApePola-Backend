import { MessagesProcessor } from '../src/modules/notifications/cron/messages.processor.js';
import { NotificationsRepository } from '../src/modules/notifications/repository/notifications.repository.js';
import { UsersService } from '../src/modules/users/services/users.service.js';
import { PNG, start, type World, putFile, withFile } from './helpers.js';

type User = Awaited<ReturnType<World['user']>>;

describe('Sellers (SEL, STO)', () => {
  let w: World, admin: User, finance: User, form: any;
  beforeAll(async () => {
    w = await start();
    [admin, finance] = [await w.user('Dilani', 'admin'), await w.user('Saman', 'finance')];
    const categoryIds = (await w.http().get('/api/categories')).body.slice(0, 2).map((c: any) => c.id);
    form = {
      kind: 'registered', businessName: 'Village Craft House', ownerName: 'Kumari Perera', nicNumber: '856543210v', brNumber: 'PV 1234', districtId: 7,
      shop: { name: 'Village Craft House', description: { en: 'Handmade baskets' }, categoryIds, pickup: { name: 'Workshop', address: '45 Main Street, Kuruwita', districtId: 7, openingHours: { mon: ['08:00', '17:00'] } }, bankAccount: { bank: 'Bank of Ceylon', branch: 'Ratnapura', accountName: 'Kumari Perera', accountNumber: '0071 234 567' } },
    };
  });
  afterAll(() => w.app.close());
  beforeEach(() => w.redis.flushdb());

  const upload = (u: User, type: string, file = PNG, path = '/seller/application/documents') => withFile(u, (fileKey) => u.call('post', path).send({ type, fileKey }), file);
  async function submitted(data = form, types = ['nic', 'br', 'bank_proof']) {
    const u = await w.user();
    await u.call('put', '/seller/application').send(data).expect(200);
    for (const t of types) await upload(u, t).expect(200);
    const app = (await u.call('post', '/seller/application/submit').send({ acceptTerms: true }).expect(200)).body;
    return { u, id: app.id as string };
  }
  const review = async (id: string, types: string[]) => {
    const b = (await admin.call('post', `/admin/sellers/${id}/start-review`).expect(200)).body;
    for (const t of types) await admin.call('post', `/admin/documents/${b.documentIds[t]}/approve`).expect(200);
    return b;
  };
  async function approved(data = form, types = ['nic', 'br', 'bank_proof']) {
    const s = await submitted(data, types);
    const { documentIds } = await review(s.id, types);
    const b = (await admin.call('post', `/admin/sellers/${s.id}/approve`).expect(200)).body;
    return { ...s, documentIds, slug: b.shop?.slug as string, qr: b.shop?.qrCode as string };
  }

  it('takes Kumari from application to an open shop (SEL-01 to SEL-13)', async () => {
    const u = await w.user();
    await u.call('get', '/seller/application').expect(404);
    let app = (await u.call('put', '/seller/application').send(form).expect(200)).body;
    expect(app).toMatchObject({ status: 'draft', nicNumber: '856543210V', bankAccounts: [{ last4: '4567', status: 'pending', isActive: false }] });
    expect(JSON.stringify(app)).not.toContain('0071234567');
    await u.call('post', '/seller/application/submit').send({ acceptTerms: false }).expect(400);
    expect((await u.call('post', '/seller/application/submit').send({ acceptTerms: true }).expect(422)).body.documents).toEqual(['nic', 'br', 'bank_proof']);
    for (const t of ['nic', 'br', 'bank_proof']) await upload(u, t).expect(200);
    app = (await u.call('post', '/seller/application/submit').send({ acceptTerms: true }).expect(200)).body;
    expect(app.status).toBe('submitted');
    await u.call('put', '/seller/application').send(form).expect(409);
    await upload(u, 'nic').expect(409);

    await admin.call('post', `/admin/sellers/${app.id}/approve`).expect(422);
    const b = await review(app.id, ['nic']);
    expect((await admin.call('post', `/admin/sellers/${app.id}/approve`).expect(422)).body.code).toBe('DOCUMENTS_NOT_APPROVED');
    await admin.call('post', `/admin/documents/${b.documentIds.br}/approve`).expect(200);
    const done = (await admin.call('post', `/admin/sellers/${app.id}/approve`).expect(200)).body;
    expect(done).toMatchObject({ status: 'approved', plan: { name: 'standard', endsAt: null }, shop: { isActive: true, badge: 'business' } });
    const shop = (await w.http().get(`/api/stores/${done.shop.slug}`).expect(200)).body;
    expect(shop).toMatchObject({ name: 'Village Craft House', badge: 'business' });
    for (const secret of ['856543210V', 'PV 1234', '0071234567']) expect(JSON.stringify(shop)).not.toContain(secret);
    const inbox = (await u.call('get', '/me/notifications')).body;
    expect(inbox).toMatchObject({ unread: 1, items: [{ event: 'application.approved', title: 'Your shop is approved' }] });
    await u.call('post', '/me/notifications/read').expect(204);
    expect((await u.call('get', '/me/notifications')).body.unread).toBe(0);
    const [t] = await w.db.query('SELECT terms_version, terms_accepted_at FROM businesses WHERE id = $1', [app.id]);
    expect(t.terms_version).toBeTruthy();
    expect(t.terms_accepted_at).toBeTruthy();
  });

  it('shows a file only through a short link, to the right people, and records it (SEL-02, QLT-04)', async () => {
    const { u, id } = await submitted();
    const nic = (await admin.call('get', `/admin/sellers/${id}`)).body.documentIds.nic;
    const support = await w.user('Ruwan', 'support');
    await u.call('post', `/admin/documents/${nic}/link`).expect(403);
    await support.call('post', `/admin/documents/${nic}/link`).expect(403);
    await finance.call('post', `/admin/documents/${nic}/link`).expect(200);
    const link = (await admin.call('post', `/admin/documents/${nic}/link`).expect(200)).body;
    expect(new Date(link.expiresAt).getTime() - Date.now()).toBeLessThan(5 * 60_000 + 1000);
    expect((await fetch(link.url)).status).toBe(200);
    expect((await fetch(link.url.split('?')[0])).ok).toBe(false);
    expect((await admin.call('get', `/admin/audit-logs?entityId=${id}`)).body.items[0]).toMatchObject({ action: 'document.open.nic', userId: admin.id });
  });

  it('reads the real file type and size (QLT-05)', async () => {
    const u = await w.user();
    await u.call('put', '/seller/application').send(form);
    expect((await upload(u, 'nic', Buffer.from('<script>alert(1)</script>')).expect(400)).body.code).toBe('FILE_TYPE');
    expect((await upload(u, 'nic', Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)])).expect(400)).body.code).toBe('FILE_TOO_LARGE');
    await upload(u, 'nic', Buffer.concat([Buffer.from('%PDF-1.7'), Buffer.alloc(6 * 1024 * 1024)])).expect(200);
    await upload(u, 'nic', Buffer.concat([Buffer.from('%PDF-1.7'), Buffer.alloc(10 * 1024 * 1024)])).expect(400);
    await upload(u, 'passport').expect(400);
    await u.call('post', '/seller/application/documents').send({ type: 'nic' }).expect(400);
  });

  it('rejects with a reason, and the seller can apply again (SEL-04, SEL-12)', async () => {
    const { u, id } = await submitted();
    const b = await review(id, ['br']);
    await admin.call('post', `/admin/documents/${b.documentIds.nic}/reject`).send({}).expect(400);
    await admin.call('post', `/admin/documents/${b.documentIds.nic}/reject`).send({ reason: 'Document is not clear' }).expect(200);
    await admin.call('post', `/admin/sellers/${id}/reject`).send({ reason: 'Send a clear NIC photo' }).expect(200);
    const app = (await u.call('get', '/seller/application')).body;
    expect(app).toMatchObject({ status: 'rejected', reason: 'Send a clear NIC photo' });
    expect(app.documents.find((d: any) => d.type === 'nic')).toMatchObject({ status: 'rejected', reason: 'Document is not clear' });
    expect((await u.call('post', '/seller/application/submit').send({ acceptTerms: true }).expect(422)).body.documents).toEqual(['nic']);
    await upload(u, 'nic').expect(200);
    await u.call('put', '/seller/application').send({ ...form, brNumber: 'PV 9999' }).expect(200); // a new number needs a new check
    const again = (await u.call('post', '/seller/application/submit').send({ acceptTerms: true }).expect(200)).body;
    expect(again.documents.map((d: any) => d.status)).toEqual(['pending', 'pending', 'pending']);
  });

  it('keeps a saved form without a bank account, and asks for one before sending', async () => {
    const u = await w.user();
    const { bankAccount, ...shop } = form.shop;
    expect((await u.call('put', '/seller/application').send({ ...form, shop }).expect(200)).body).toMatchObject({ status: 'draft', bankAccounts: [], shop: { name: 'Village Craft House' } });
    expect((await u.call('post', '/seller/application/submit').send({ acceptTerms: true }).expect(422)).body.code).toBe('BANK_NEEDED');
    await u.call('put', '/seller/application').send({ ...form, shop: { ...shop, bankAccount } }).expect(200);
    // Leaving it out later keeps it.
    expect((await u.call('put', '/seller/application').send({ ...form, shop }).expect(200)).body.bankAccounts).toMatchObject([{ last4: '4567', status: 'pending' }]);
  });

  it('lists what must be checked, and never approves a file that nobody opened (SEL-11, SEL-12)', async () => {
    const name = `Shop ${Date.now()}`;
    const list = async (l: string) => (await admin.call('get', `/admin/sellers?list=${l}&q=${encodeURIComponent(name)}`).expect(200)).body;
    const { u, id } = await submitted({ ...form, businessName: name });
    expect((await list('open')).items).toMatchObject([{ id, status: 'submitted', documentsToCheck: 3, isVerified: false }]);
    const { documentIds } = await review(id, ['nic', 'br', 'bank_proof']);
    expect(Object.values((await admin.call('post', `/admin/sellers/${id}/approve`).expect(200)).body.contact).filter(Boolean)).toEqual([u.contact]);
    expect([(await list('open')).total, (await list('approved')).total]).toEqual([0, 1]);
    expect((await list('approved')).counts.approved).toBeGreaterThan(0);

    await admin.call('post', `/admin/documents/${documentIds.nic}/reject`).send({ reason: 'Not clear' }).expect(200);
    await upload(u, 'nic').expect(200);
    expect((await list('open')).items).toMatchObject([{ id, status: 'approved', documentsToCheck: 1, isVerified: false }]);
    const seen = (await admin.call('post', `/admin/documents/${documentIds.nic}/link`).expect(200)).body.version;
    await upload(u, 'nic').expect(200);
    expect((await admin.call('post', `/admin/documents/${documentIds.nic}/approve`).send({ version: seen }).expect(409)).body.code).toBe('FILE_CHANGED');
    const { version } = (await admin.call('post', `/admin/documents/${documentIds.nic}/link`)).body;
    await admin.call('post', `/admin/documents/${documentIds.nic}/approve`).send({ version }).expect(200);
    expect((await list('open')).total).toBe(0);
  });

  it('hides the shop at once when an approval is taken back, and the link and QR code stay the same (SEL-11, SEL-14, SEL-16)', async () => {
    const s = await approved();
    expect((await w.http().get(`/api/stores/qr/${s.qr}`)).body.slug).toBe(s.slug);
    await admin.call('post', `/admin/documents/${s.documentIds.nic}/reject`).send({ reason: 'Looks changed' }).expect(200);
    await w.http().get(`/api/stores/${s.slug}`).expect(404);
    expect((await w.http().get(`/api/stores/qr/${s.qr}`).expect(200)).body.slug).toBeNull();
    await upload(s.u, 'nic').expect(200);
    await w.http().get(`/api/stores/${s.slug}`).expect(404);
    await admin.call('post', `/admin/documents/${s.documentIds.nic}/approve`).expect(200);
    await s.u.call('patch', '/seller/store').send({ name: 'Kumari Crafts' }).expect(200);
    expect((await w.http().get(`/api/stores/${s.slug}`).expect(200)).body.name).toBe('Kumari Crafts');
    expect((await w.http().get(`/api/stores/qr/${s.qr}`)).body.slug).toBe(s.slug);
    await expect(w.db.query(`UPDATE stores SET slug = 'other' WHERE slug = $1`, [s.slug])).rejects.toThrow(/never change/);
    await upload(s.u, 'nic').expect(409); // an approved document stays
  });

  it('hides the shop of a suspended owner, also when it is approved meanwhile, and shows it again (AUTH-07)', async () => {
    const [s, waiting] = [await approved(), await submitted()];
    const shop = (status: number) => w.http().get(`/api/stores/${s.slug}`).expect(status);
    const person = (u: User, step: string) => admin.call('post', `/admin/users/${u.id}/${step}`).send({ reason: 'Fake products' }).expect(200);
    const found = async () => (await w.http().get('/api/stores?size=48').expect(200)).body.items.some((x: any) => x.slug === s.slug);
    expect(await found()).toBe(true);
    await person(s.u, 'suspend');
    await shop(404);
    expect(await found()).toBe(false);
    await person(s.u, 'reactivate');
    expect((await shop(200)).body.badge).toBe('business');

    await person(waiting.u, 'suspend');
    await review(waiting.id, ['nic', 'br', 'bank_proof']);
    expect((await admin.call('post', `/admin/sellers/${waiting.id}/approve`).expect(200)).body.shop.isActive).toBe(false);
    await person(waiting.u, 'reactivate');
    expect((await admin.call('get', `/admin/sellers/${waiting.id}`).expect(200)).body.shop.isActive).toBe(true);

    // A shop that was hidden for another reason stays hidden.
    await person(s.u, 'suspend');
    await admin.call('post', `/admin/documents/${s.documentIds.nic}/reject`).send({ reason: 'Not clear' }).expect(200);
    await person(s.u, 'reactivate');
    await shop(404);
  });

  it('checks again after the owner or numbers change (SEL-12)', async () => {
    const s = await approved();
    const identity = { kind: 'registered', ownerName: 'Kumari Perera', nicNumber: '856543210V', brNumber: 'PV 1234' };
    expect((await s.u.call('put', '/seller/identity').send(identity).expect(200)).body.shop.isActive).toBe(true);
    const changed = (await s.u.call('put', '/seller/identity').send({ ...identity, nicNumber: '198565432109' }).expect(200)).body;
    expect(changed.shop).toMatchObject({ isActive: false, badge: 'none' });
    expect(changed.documents.filter((d: any) => d.type !== 'bank_proof').map((d: any) => d.status)).toEqual(['pending', 'pending']);
  });

  it('changes a bank account only with a code and finance approval (SEL-06, D10)', async () => {
    const s = await approved();
    const find = async () => (await finance.call('get', '/admin/bank-accounts?size=100').expect(200)).body.items.find((a: any) => a.businessId === s.id);
    const first = await find();
    expect(first.accountNumber).toBe('0071234567');
    await admin.call('post', `/admin/bank-accounts/${first.id}/approve`).expect(403);
    await finance.call('post', `/admin/bank-accounts/${first.id}/approve`).expect(200);
    await finance.call('post', `/admin/bank-accounts/${first.id}/approve`).expect(409);
    const bank = { bank: 'HNB', branch: 'Kuruwita', accountName: 'Kumari Perera', accountNumber: '99887766' };
    await s.u.call('put', '/seller/bank-account').send({ ...bank, code: '123456' }).expect(400);
    await s.u.call('post', '/seller/bank-account/code').expect(202);
    await s.u.call('put', '/seller/bank-account').send({ ...bank, code: w.codeFor(s.u.contact) }).expect(200);
    const active = async () => (await w.db.query('SELECT account_number FROM bank_accounts WHERE business_id = $1 AND is_active', [s.id])).map((r: any) => r.account_number);
    expect(await active()).toEqual(['0071234567']); // the old one is used until finance agrees
    await finance.call('post', `/admin/bank-accounts/${(await find()).id}/approve`).expect(200);
    expect(await active()).toEqual(['99887766']);
    // Finance looks at one account while the seller changes it: only the new one can be approved.
    const change = async (accountNumber: string) => {
      await w.redis.flushdb(); // one code a minute
      await s.u.call('post', '/seller/bank-account/code').expect(202);
      return s.u.call('put', '/seller/bank-account').send({ ...bank, accountNumber, code: w.codeFor(s.u.contact) }).expect(200);
    };
    await change('11112222');
    const seen = await find();
    expect((await change('33334444')).body.bankAccounts.map((a: any) => [a.last4, a.status])).toEqual([['4444', 'pending'], ['7766', 'approved']]);
    expect((await finance.call('post', `/admin/bank-accounts/${seen.id}/approve`).expect(409)).body.code).toBe('ACCOUNT_CHANGED');
    expect(await active()).toEqual(['99887766']);
    expect((await find()).accountNumber).toBe('33334444');
  });

  it('accepts one decision when two administrators click together', async () => {
    const { id } = await submitted();
    await review(id, ['nic', 'br']);
    const other = await w.user('Second', 'admin');
    const r = await Promise.all([admin.call('post', `/admin/sellers/${id}/approve`), other.call('post', `/admin/sellers/${id}/reject`).send({ reason: 'No' })]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 422]);
  });

  it('does not let staff check their own business', async () => {
    const staff = await w.user('Both', 'admin');
    await staff.call('put', '/seller/application').send(form);
    for (const t of ['nic', 'br', 'bank_proof']) await upload(staff, t);
    const { id } = (await staff.call('post', '/seller/application/submit').send({ acceptTerms: true }).expect(200)).body;
    expect((await staff.call('post', `/admin/sellers/${id}/start-review`).expect(403)).body.code).toBe('OWN_APPLICATION');
  });

  it('accepts a hotel that only buys, without a shop or bank account', async () => {
    const { shop: _shop, ...hotel } = form;
    const s = await approved({ ...hotel, businessName: 'Gem City Hotel' }, ['nic', 'br']);
    expect(s.slug).toBeUndefined();
    await s.u.call('get', '/seller/store').expect(404);
  });

  it('lets staff fill in the form, but only the owner can send it (SEL-07)', async () => {
    const support = await w.user('Ruwan', 'support');
    const { userId } = (await support.call('post', '/admin/help-applications').send({ name: 'Somapala', contact: '0777000050', language: 'si' }).expect(201)).body;
    const path = `/admin/help-applications/${userId}`;
    await support.call('put', path).send({ ...form, kind: 'individual', brNumber: undefined }).expect(200);
    for (const t of ['nic', 'bank_proof']) await upload(support, t, PNG, `${path}/documents`).expect(200);
    await support.call('post', `${path}/ask-owner`).expect(202);
    expect(w.codes.at(-1)).toMatchObject({ contact: { value: '94777000050' }, language: 'si' });
    const confirm = { contact: '0777000050', acceptTerms: true };
    await w.http().post('/api/seller/application/confirm').send({ ...confirm, code: '111111' === w.codeFor('94777000050') ? '222222' : '111111' }).expect(400);
    await w.http().post('/api/seller/application/confirm').send({ ...confirm, code: w.codeFor('94777000050') }).expect(200);
    expect((await w.db.query('SELECT status FROM businesses WHERE owner_user_id = $1', [userId]))[0].status).toBe('submitted');
  });

  it('gives shops with the same name, or a Sinhala name, their own links', async () => {
    const [a, b] = await Promise.all([approved(), approved()]);
    expect(a.slug).not.toBe(b.slug);
    const c = await approved({ ...form, shop: { ...form.shop, name: 'අත්කම් නිවස' } });
    expect(c.slug).toMatch(/^shop-[0-9a-f]{6}$/);
  });

  it('edits the shop, its photo and a short closing (STO-01, STO-03)', async () => {
    const s = await approved();
    await s.u.call('patch', '/seller/store').send({ isActive: true }).expect(400);
    await s.u.call('patch', '/seller/store').send({ openingHours: { mon: ['17:00', '08:00'] } }).expect(400);
    const shop = (await s.u.call('patch', '/seller/store').send({ description: { si: 'අතින් කළ කූඩ' }, isClosed: true }).expect(200)).body;
    expect(shop).toMatchObject({ isClosed: true, description: { en: 'Handmade baskets', si: 'අතින් කළ කූඩ' } });
    // Empty hours and an empty town take the old ones away.
    await s.u.call('patch', '/seller/store').send({ openingHours: { mon: ['08:00', '17:00'] } }).expect(200);
    expect((await s.u.call('patch', '/seller/store').send({ openingHours: null, townId: null, description: { si: '' } }).expect(200)).body).toMatchObject({ openingHours: null, townId: null, description: { en: 'Handmade baskets', si: '' } });
    const { logoUrl } = (await s.u.call('put', '/seller/store/images/logo').send({ fileKey: await putFile(s.u) }).expect(200)).body;
    expect((await fetch(logoUrl)).status).toBe(200);
    await s.u.call('put', '/seller/store/images/logo').send({ fileKey: await putFile(s.u, Buffer.from('%PDF-1.7 ')) }).expect(400);
    expect((await w.http().get('/api/stores?q=village&districtId=7&size=100').expect(200)).body.items.map((x: any) => x.slug)).toContain(s.slug);
  });

  it('keeps a message until it is sent, and sends it once (NOT-05)', async () => {
    const repo = w.app.get(NotificationsRepository);
    const s = await approved();
    const [n] = await w.db.query(`SELECT id FROM notifications WHERE user_id = $1 AND channel = 'email' AND event = 'application.approved'`, [s.u.id]);
    expect(w.emails).toContain(n.id);
    const sent: string[] = [];
    let broken = true;
    const mail = { send: async (to: string) => { if (broken) throw new Error('Email is down'); sent.push(to); } };
    const processor = new MessagesProcessor(repo, w.app.get(UsersService), mail as never, {} as never);
    const job = (attemptsMade: number) => ({ name: 'notification', data: { id: n.id }, attemptsMade, opts: { attempts: 6 } }) as never;
    await expect(processor.process(job(0))).rejects.toThrow('Email is down');
    await w.db.query(`UPDATE notifications SET created_at = now() - interval '5 minutes' WHERE id = $1`, [n.id]);
    expect((await repo.waiting()).map((x) => x.id)).toContain(n.id);
    broken = false;
    await processor.process(job(1));
    await processor.process(job(1));
    expect(sent).toEqual([s.u.contact]);
    expect((await repo.waiting()).map((x) => x.id)).not.toContain(n.id);
  });
  it('remembers the version of the seller terms that was read (SEL-03)', async () => {
    const terms = (version: number) => admin.call('put', '/admin/pages/seller-terms').send({ title: { en: 'Seller terms' }, content: { en: `Text ${version}` }, version });
    try {
      await terms(0).expect(200);
      const u = await w.user();
      await u.call('put', '/seller/application').send(form).expect(200);
      for (const t of ['nic', 'br', 'bank_proof']) await upload(u, t).expect(200);
      const send = (termsVersion?: number) => u.call('post', '/seller/application/submit').send({ acceptTerms: true, termsVersion });
      expect((await send().expect(409)).body.code).toBe('TERMS_CHANGED');
      await terms(1).expect(200);
      expect((await send(1).expect(409)).body.code).toBe('TERMS_CHANGED');
      const { id } = (await send(2).expect(200)).body;
      expect((await w.db.query('SELECT terms_version FROM businesses WHERE id = $1', [id]))[0].terms_version).toBe('v2');
    } finally { await w.db.query('DELETE FROM policy_pages'); }
  });
});
