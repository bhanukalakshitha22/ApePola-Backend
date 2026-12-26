import { randomUUID } from 'node:crypto';
import { StorageService } from '../src/services/storage/storage.service.js';
import { PNG, putFile, start, withFile, type World } from './helpers.js';
import type { User } from './shop.js';

/** Files go straight to the storage. These are the ways someone could try to misuse that. */
describe('Direct uploads (QLT-04, QLT-05)', () => {
  let w: World, nimal: User, saman: User;
  const PDF = Buffer.concat([Buffer.from('%PDF-1.7'), Buffer.alloc(100)]);
  beforeAll(async () => { w = await start(); nimal = await w.user('Nimal'); saman = await w.user('Saman'); });
  afterAll(() => w.app.close());
  beforeEach(() => w.redis.flushdb());

  const link = async (u = nimal) => (await u.call('post', '/uploads').send({ count: 1 }).expect(201)).body[0] as { key: string; url: string; headers: Record<string, string> };
  const put = (l: { url: string; headers: Record<string, string> }, body: Buffer = PNG, x = {}) => fetch(l.url, { method: 'PUT', headers: { ...l.headers, ...x }, body: new Uint8Array(body) });
  const ticket = (key: string, u = nimal) => u.call('post', '/me/tickets').send({ type: 'other', subject: 'Help', text: 'Look', files: [{ key, name: 'a.png' }] });
  const use = async (key: string, u = nimal) => { const r = await ticket(key, u); return r.status === 201 ? 'ok' : r.body.code; };

  it('gives up to 5 links, only to people who are logged in', async () => {
    await w.http().post('/api/uploads').send({ count: 1 }).expect(401);
    for (const count of [0, 6, 1.5, 'x']) await nimal.call('post', '/uploads').send({ count }).expect(400);
    const all = (await nimal.call('post', '/uploads').send({ count: 5 }).expect(201)).body;
    expect(new Set(all.map((l: any) => l.key)).size).toBe(5);
    expect((await nimal.call('post', '/uploads').expect(201)).body).toHaveLength(1);
  });
  it('lets a link only create its own file', async () => {
    const l = await link();
    expect((await put(l)).status).toBe(201);
    expect((await put(l, Buffer.from('other'))).status).toBeGreaterThanOrEqual(400); // never twice
    for (const method of ['GET', 'HEAD', 'DELETE']) expect((await fetch(l.url, { method })).status).toBe(403);
    const other = await link();
    expect((await put({ ...l, url: l.url.replace(l.key, other.key) })).status).toBe(403);
    expect((await put({ ...l, url: l.url.replace('/uploads/', '/public/') })).status).toBe(403);
    expect((await fetch(l.url.split('?')[0])).status).toBeGreaterThanOrEqual(400); // nobody can read uploads
  });
  it('lets a website of another address send the file (CORS)', async () => {
    const l = await link();
    const r = await fetch(l.url, { method: 'OPTIONS', headers: { origin: 'http://localhost:3000', 'access-control-request-method': 'PUT', 'access-control-request-headers': 'x-ms-blob-type,content-type' } });
    expect(r.status).toBe(200);
    expect(['*', 'http://localhost:3000']).toContain(r.headers.get('access-control-allow-origin'));
  });
  it('takes a key only from the person who uploaded', async () => {
    const key = await putFile(nimal);
    expect(await use(key, saman)).toBe('UPLOAD_NOT_FOUND');
    expect(await use(randomUUID())).toBe('UPLOAD_NOT_FOUND');
    expect(await use((await link()).key)).toBe('UPLOAD_NOT_FOUND'); // nothing was sent yet
    for (const bad of ['../x', `${nimal.id}/${key}`, 'https://evil.lk/a.png', '']) await ticket(bad).expect(400);
    await nimal.call('post', '/me/tickets').send({ type: 'other', subject: 'x', text: 'x', files: Array.from({ length: 6 }, () => ({ key: randomUUID() })) }).expect(400);
    await nimal.call('post', '/me/tickets').send({ type: 'other', subject: 'x', text: 'x', files: [{ key }, { key }] }).expect(400);
    expect(await use(key)).toBe('ok');
  });
  it('reads the real type and size, and deletes what it refuses', async () => {
    for (const [file, code] of [[Buffer.from('MZ program'), 'FILE_TYPE'], [Buffer.alloc(0), 'FILE_TYPE'], [Buffer.from('%P'), 'FILE_TYPE'], [Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]), 'FILE_TOO_LARGE']] as const) {
      const key = await putFile(nimal, file);
      expect(await use(key)).toBe(code);
      expect(await use(key)).toBe('UPLOAD_NOT_FOUND');
    }
  });
  it('keeps its own copy with the right type, whatever the browser said', async () => {
    const l = await link();
    expect((await put(l, PNG, { 'content-type': 'text/html' })).status).toBe(201);
    const t = (await ticket(l.key).expect(201)).body;
    const { url } = (await nimal.call('get', `/me/tickets/${t.id}/files/${t.messages[0].files[0].id}`).expect(200)).body;
    const r = await fetch(url);
    expect([r.status, r.headers.get('content-type'), url.includes('/private/')]).toEqual([200, 'image/png', true]);
    expect(Buffer.from(await r.arrayBuffer()).equals(PNG)).toBe(true);
  });
  it('can use the same key again when the request did not work', async () => {
    const key = await putFile(nimal, PDF);
    await nimal.call('post', '/me/tickets').send({ type: 'wrong', subject: 'x', text: 'x', files: [{ key }] }).expect(400);
    expect(await use(key)).toBe('ok');
  });
  it('deletes only uploads that are older than a day', async () => {
    const storage = w.app.get(StorageService);
    const key = await putFile(nimal);
    await storage.removeOldUploads(new Date(Date.now() - 24 * 3_600_000));
    expect(await use(key)).toBe('ok');
    const t = (await withFile(nimal, (k) => ticket(k)).expect(201)).body;
    // Only this test's own files, because other tests upload at the same time.
    const uploads = (storage as any).client.getContainerClient('uploads');
    const list = async () => { let n = 0; for await (const _ of uploads.listBlobsFlat({ prefix: `${nimal.id}/` })) n++; return n; };
    expect(await list()).toBeGreaterThan(0);
    const all = uploads.constructor.prototype.listBlobsFlat;
    vi.spyOn(uploads.constructor.prototype, 'listBlobsFlat').mockImplementation(function (this: unknown) { return all.call(this, { prefix: `${nimal.id}/` }); });
    await storage.removeOldUploads(new Date(Date.now() + 60_000));
    vi.restoreAllMocks();
    expect(await list()).toBe(0);
    const { url } = (await nimal.call('get', `/me/tickets/${t.id}/files/${t.messages[0].files[0].id}`).expect(200)).body;
    expect((await fetch(url)).status).toBe(200); // the copy stays
  });
});
