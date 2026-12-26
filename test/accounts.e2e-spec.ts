import { PASSWORD, start, type World } from './helpers.js';

describe('Accounts (AUTH)', () => {
  let w: World;
  beforeAll(async () => { w = await start(); });
  afterAll(() => w.app.close());
  beforeEach(() => w.redis.flushdb());
  const wrong = (code: string) => (code === '000000' ? '000001' : '000000');

  it('registers with a mobile number and needs the code before login (AUTH-01, AUTH-03)', async () => {
    const reg = { name: 'Nimal', contact: '077 700 0001', password: PASSWORD, language: 'si' };
    await w.http().post('/api/auth/register').send(reg).expect(202);
    expect(w.codes.at(-1)).toMatchObject({ contact: { channel: 'sms', value: '94777000001' }, language: 'si' });
    expect((await w.http().post('/api/auth/login').send(reg).expect(400)).body.code).toBe('INVALID_INPUT'); // extra fields are refused
    expect((await w.http().post('/api/auth/login').send({ contact: reg.contact, password: PASSWORD }).expect(403)).body.code).toBe('ACCOUNT_NOT_VERIFIED');
    const res = await w.http().post('/api/auth/verify').send({ contact: '+94777000001', code: w.codeFor('94777000001') }).expect(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toContain('refresh');
    expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly/);
    await w.http().post('/api/auth/login').send({ contact: '0777000001', password: PASSWORD }).expect(200);
    await w.redis.flushdb();
    expect((await w.http().post('/api/auth/register').send(reg).expect(409)).body.code).toBe('CONTACT_USED');
  });

  it('stores no password or code as plain text (QLT-03)', async () => {
    const u = await w.user();
    const [row] = await w.db.query('SELECT password_hash, code_hash FROM users u JOIN verification_codes c ON c.user_id = u.id WHERE u.id = $1', [u.id]);
    expect(row.password_hash).toMatch(/^\$argon2id\$/);
    expect(row.code_hash).not.toContain(w.codeFor(u.contact));
    expect(JSON.stringify((await u.call('get', '/me')).body)).not.toContain('argon2');
  });

  it('stops after 5 wrong codes, also when they come at the same moment (AUTH-02)', async () => {
    const contact = 'guess@example.lk';
    await w.http().post('/api/auth/register').send({ name: 'G', contact, password: PASSWORD, language: 'en' }).expect(202);
    const code = w.codeFor(contact);
    await Promise.all(Array.from({ length: 12 }, () => w.http().post('/api/auth/verify').send({ contact, code: wrong(code) }).expect(400)));
    expect((await w.db.query('SELECT attempts FROM verification_codes WHERE target = $1', [contact]))[0].attempts).toBe(5);
    await w.http().post('/api/auth/verify').send({ contact, code }).expect(400);
  });

  it('refuses an old code, and a code works once', async () => {
    const contact = 'old@example.lk';
    await w.http().post('/api/auth/register').send({ name: 'O', contact, password: PASSWORD, language: 'en' });
    await w.db.query(`UPDATE verification_codes SET expires_at = now() - interval '1 second' WHERE target = $1`, [contact]);
    await w.http().post('/api/auth/verify').send({ contact, code: w.codeFor(contact) }).expect(400);
    await w.redis.flushdb();
    await w.http().post('/api/auth/send-code').send({ contact }).expect(202);
    const code = w.codeFor(contact);
    const both = await Promise.all([1, 2].map(() => w.http().post('/api/auth/verify').send({ contact, code })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it('sends one code a minute, and does not say who has an account', async () => {
    const u = await w.user();
    await w.http().post('/api/auth/forgot-password').send({ contact: u.contact }).expect(202);
    expect((await w.http().post('/api/auth/forgot-password').send({ contact: u.contact }).expect(429)).headers['retry-after']).toBeTruthy();
    await w.http().post('/api/auth/forgot-password').send({ contact: 'nobody@example.lk' }).expect(202);
    await w.http().post('/api/auth/forgot-password').send({ contact: 'nobody@example.lk' }).expect(429);
  });

  it('limits password guesses', async () => {
    const u = await w.user();
    for (let i = 0; i < 10; i++) await w.http().post('/api/auth/login').send({ contact: u.contact, password: 'wrong' }).expect(401);
    await w.http().post('/api/auth/login').send({ contact: u.contact, password: PASSWORD }).expect(429);
  });

  it('resets a password and ends every login (AUTH-04)', async () => {
    const u = await w.user();
    await w.http().post('/api/auth/forgot-password').send({ contact: u.contact });
    await w.http().post('/api/auth/reset-password').send({ contact: u.contact, code: w.codeFor(u.contact), password: 'another-password' }).expect(204);
    await u.call('get', '/me').expect(401);
    await w.http().post('/api/auth/login').send({ contact: u.contact, password: PASSWORD }).expect(401);
    await w.http().post('/api/auth/login').send({ contact: u.contact, password: 'another-password' }).expect(200);
  });

  it('renews a login, allows two tabs, and ends it when an old token comes back later', async () => {
    const u = await w.user();
    const old = u.cookie.split(';')[0];
    const res = await w.http().post('/api/auth/refresh').set('Cookie', old).expect(200);
    const fresh = res.headers['set-cookie'][0].split(';')[0];
    expect(fresh).not.toBe(old);
    expect((await w.http().post('/api/auth/refresh').set('Cookie', old).expect(200)).headers['set-cookie']).toBeUndefined();
    await w.db.query(`UPDATE sessions SET rotated_at = now() - interval '1 minute' WHERE user_id = $1`, [u.id]);
    await w.http().post('/api/auth/refresh').set('Cookie', old).expect(401);
    await w.http().post('/api/auth/refresh').set('Cookie', fresh).expect(401);
    await w.http().post('/api/auth/refresh').expect(401);
  });

  it('logs out at once', async () => {
    const u = await w.user();
    await w.http().post('/api/auth/logout').set('Cookie', u.cookie.split(';')[0]).expect(204);
    await u.call('get', '/me').expect(401);
  });

  it('changes an email only after its own code', async () => {
    const [u, other] = [await w.user(), await w.user()];
    await u.call('post', '/auth/change-contact').send({ contact: other.contact }).expect(409);
    await u.call('post', '/auth/change-contact').send({ contact: '0777000009' }).expect(202);
    expect((await u.call('get', '/me')).body.phone).toBeNull();
    expect((await u.call('post', '/auth/change-contact/confirm').send({ code: w.codeFor('94777000009') }).expect(200)).body).toMatchObject({ phone: '94777000009', email: u.contact });
  });

  it('keeps exactly one default address (AUTH-05)', async () => {
    const [u, other] = [await w.user(), await w.user()];
    const a = { label: 'Home', receiverName: 'Nimal', phone: '0771234567', line: '12 Temple Road', town: 'Kuruwita', districtId: 7 };
    await u.call('post', '/me/addresses').send(a).expect(201);
    await Promise.all(['Office', 'Mother'].map((label) => u.call('post', '/me/addresses').send({ ...a, label, isDefault: true }).expect(201)));
    let list = (await u.call('get', '/me/addresses')).body;
    expect(list).toHaveLength(3);
    expect(list.filter((x: any) => x.isDefault)).toHaveLength(1);
    expect(list[0].phone).toBe('94771234567');
    await other.call('put', `/me/addresses/${list[0].id}`).send(a).expect(404);
    await other.call('delete', `/me/addresses/${list[0].id}`).expect(404);
    list = (await u.call('delete', `/me/addresses/${list[0].id}`).expect(200)).body;
    expect(list.filter((x: any) => x.isDefault)).toHaveLength(1);
    await u.call('post', '/me/addresses').send({ ...a, districtId: 999 }).expect(400);
    await u.call('post', '/me/addresses').send({ ...a, phone: '0112345678' }).expect(400);
  });

  it('suspends at once, records it, and lets nobody but an administrator do it (AUTH-06, AUTH-07)', async () => {
    const [admin, u] = [await w.user('Dilani', 'admin'), await w.user()];
    await u.call('post', `/admin/users/${admin.id}/suspend`).send({ reason: 'x' }).expect(403);
    await w.http().get('/api/admin/users').expect(401);
    await admin.call('post', `/admin/users/${u.id}/suspend`).send({}).expect(400);
    await admin.call('post', `/admin/users/${admin.id}/suspend`).send({ reason: 'x' }).expect(403);
    await admin.call('post', `/admin/users/${u.id}/suspend`).send({ reason: 'Fake products' }).expect(200);
    await u.call('get', '/me').expect(401);
    await w.http().post('/api/auth/refresh').set('Cookie', u.cookie.split(';')[0]).expect(401);
    expect((await w.http().post('/api/auth/login').send({ contact: u.contact, password: PASSWORD }).expect(403)).body.code).toBe('ACCOUNT_SUSPENDED');
    const log = (await admin.call('get', `/admin/audit-logs?entityId=${u.id}`)).body.items;
    expect(log[0]).toMatchObject({ action: 'user.suspend', userId: admin.id, reason: 'Fake products' });
    await admin.call('post', `/admin/users/${u.id}/reactivate`).send({ reason: 'Checked' }).expect(200);
    await w.http().post('/api/auth/login').send({ contact: u.contact, password: PASSWORD }).expect(200);
  });

  it('gives and takes staff roles, but never your own (ADM-02)', async () => {
    const [admin, u] = [await w.user('Dilani', 'admin'), await w.user()];
    await admin.call('post', `/admin/users/${admin.id}/roles`).send({ role: 'finance' }).expect(403);
    await admin.call('post', `/admin/users/${u.id}/roles`).send({ role: 'boss' }).expect(400);
    await admin.call('post', `/admin/users/${u.id}/roles`).send({ role: 'finance' }).expect(200);
    await u.call('get', '/admin/bank-accounts').expect(200);
    await admin.call('get', '/admin/bank-accounts').expect(403);
    await admin.call('delete', `/admin/users/${u.id}/roles/finance`).expect(200);
    await u.call('get', '/admin/bank-accounts').expect(403);
  });

  it('finds people and what was done, with names (ADM-02, ADM-03)', async () => {
    const [admin, u] = [await w.user('Dilani Search', 'admin'), await w.user('Ruwan Search', 'finance', 'support')];
    await w.db.query(`UPDATE users SET phone = '94779998877' WHERE id = $1`, [u.id]);
    const people = async (q: string) => (await admin.call('get', `/admin/users?${q}`).expect(200)).body.items;
    expect(await people('q=077%20999%208877')).toMatchObject([{ id: u.id, roles: ['finance', 'support'] }]);
    expect((await people('q=search&status=staff')).map((x: any) => x.id).toSorted()).toEqual([admin.id, u.id].toSorted());
    expect(JSON.stringify(await people('q=search'))).not.toContain('assword');
    await admin.call('post', `/admin/users/${u.id}/suspend`).send({ reason: 'Left the company' }).expect(200);
    const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
    const log = async (q: string) => (await admin.call('get', `/admin/audit-logs?${q}`).expect(200)).body;
    expect((await log(`q=dilani%20search&entityType=user&from=${today}&to=${today}`)).items).toMatchObject([{ action: 'user.suspend', byName: 'Dilani Search', about: 'Ruwan Search', reason: 'Left the company' }]);
    expect((await log(`entityId=${u.id}&to=2020-01-01`)).total).toBe(0);
    expect((await log('size=100')).items.length).toBeGreaterThan(0);
    await admin.call('get', '/admin/audit-logs?from=yesterday').expect(400);
  });

  it('never changes or deletes the audit log (ADM-03)', async () => {
    await expect(w.db.query(`UPDATE audit_log SET reason = 'changed'`)).rejects.toThrow(/cannot be changed/);
    await expect(w.db.query('DELETE FROM audit_log')).rejects.toThrow(/cannot be changed/);
    await expect(w.db.query('TRUNCATE audit_log')).rejects.toThrow(/cannot be changed/);
  });

  it('gives places and categories in three languages (LOC-02)', async () => {
    const places = (await w.http().get('/api/places').expect(200)).body;
    expect(places).toHaveLength(9);
    expect(places.flatMap((p: any) => p.districts)).toHaveLength(25);
    expect(JSON.stringify(places)).toContain('රත්නපුර');
    expect((await w.http().get('/api/categories').expect(200)).body).toHaveLength(8);
    expect((await w.http().get('/api/plans').expect(200)).body).toEqual([expect.objectContaining({ name: 'standard', productLimit: 10 }), expect.objectContaining({ name: 'business', monthlyPrice: '2000.00', productLimit: 15, wholesale: true })]);
    await w.http().get('/api/health').expect(200);
  });
});
