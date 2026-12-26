import { ProductsRepository } from '../src/modules/products/repository/products.repository.js';
import { start, type World } from './helpers.js';
import { shopKit, type User } from './shop.js';

describe('Products (PRD, INV, SRC, SUB-03)', () => {
  let w: World, kit: Awaited<ReturnType<typeof shopKit>>, admin: User, seller: User, cat: Record<string, string>, slug: string, towns: { id: number }[];
  beforeAll(async () => {
    w = await start();
    kit = await shopKit(w);
    ({ admin, cat } = kit);
    towns = (await w.http().get('/api/places')).body.flatMap((p: any) => p.districts).find((d: any) => d.id === 7).towns;
    ({ seller, slug } = await newSeller('Village Craft House'));
  });
  afterAll(() => w.app.close());
  beforeEach(() => w.redis.flushdb());

  const draft = (x = {}, u = seller) => kit.draft(x, u);
  const live = (x = {}, u = seller) => kit.live(x, u);
  const basket = (x = {}) => kit.basket(x);
  const { photo, checkOf, newSeller } = { photo: (u: User, id: string) => kit.photo(u, id), checkOf: (id: string) => kit.checkOf(id), newSeller: (n: string) => kit.newSeller(n) };
  const page = (s: string) => w.http().get(`/api/products/${s}`);
  const search = async (q: string) => (await w.http().get(`/api/products?size=100&${q}`).expect(200)).body.items.map((p: any) => p.id) as string[];
  const events = async (u: User) => (await u.call('get', '/me/notifications')).body.items.map((n: any) => n.event);

  it('takes a product from draft to the public page (PRD-01 to PRD-07, PRD-19)', async () => {
    const made = (await seller.call('post', '/seller/products').send(basket()).expect(201)).body;
    expect(made).toMatchObject({ status: 'draft', slug: null, price: '1500.00', minQty: 1, maxQty: 20, variants: [{ name: null, stock: 20, lowStockLevel: 5 }], availability: { type: 'in-stock', days: 0 } });
    const path = `/seller/products/${made.id}`;
    expect((await seller.call('post', `${path}/submit`).expect(422)).body.code).toBe('PHOTO_MISSING');
    const [a, b] = [await photo(seller, made.id), await photo(seller, made.id)];
    await seller.call('patch', path).send({ images: [b.id, a.id] }).expect(200);
    expect((await seller.call('post', `${path}/submit`).expect(200)).body).toMatchObject({ status: 'waiting', lastCheck: { kind: 'new', status: 'waiting' } });
    expect((await seller.call('patch', path).send({ texts: { en: { name: 'Other' } } }).expect(409)).body.code).toBe('WAITING_FOR_CHECK');
    expect(await search('q=basket')).not.toContain(made.id);

    const check = await checkOf(made.id);
    const asked = (await admin.call('get', `/admin/product-checks/${check.id}`).expect(200)).body;
    expect(asked).toMatchObject({ kind: 'new', now: null, shop: { name: 'Village Craft House', slug }, asked: { images: [b.url, a.url], category: [{ en: 'Handicrafts' }, { en: 'Baskets' }] } });
    const checks = async (q: string) => (await admin.call('get', `/admin/product-checks?size=100&${q}`).expect(200)).body;
    expect((await checks('q=village%20craft')).items.find((x: any) => x.id === check.id)).toMatchObject({ kind: 'new', name: 'Reed Basket', shop: 'Village Craft House', imageUrl: b.url, productStatus: 'waiting' });
    expect(await checks('q=100%25')).toMatchObject({ items: [], total: 0, counts: { waiting: expect.any(Number) } });
    await seller.call('post', `/admin/product-checks/${check.id}/approve`).expect(403);
    await admin.call('post', `/admin/product-checks/${check.id}/approve`).expect(200);
    await admin.call('post', `/admin/product-checks/${check.id}/approve`).expect(409);

    expect((await checks('status=approved&q=reed')).items[0]).toMatchObject({ id: check.id, productStatus: 'live', reviewedAt: expect.any(String) });
    const p = (await seller.call('get', path)).body;
    expect(p.slug).toMatch(/^reed-basket-\d+$/);
    const shown = (await page(p.slug).expect(200)).body;
    expect(shown).toMatchObject({ name: { en: 'Reed Basket', si: 'පන් කූඩය' }, category: 'handicrafts', subcategory: 'baskets', fromPrice: '1500.00', images: [b.url, a.url], store: { slug, badge: 'identity' }, availability: { canOrder: true }, priceLevels: [] });
    expect((await fetch(shown.imageUrl)).status).toBe(200);
    expect(await events(seller)).toContain('product.approved');
    expect((await admin.call('get', `/admin/audit-logs?entityId=${made.id}`)).body.items[0]).toMatchObject({ action: 'product.new.approved' });
  });

  it('keeps the old version until an edit is approved, and prices change at once (PRD-18, PRD-19)', async () => {
    const p = await live();
    const path = `/seller/products/${p.id}`;
    const edit = (await seller.call('patch', path).send({ texts: { en: { name: 'Big Basket', description: 'New' } }, price: 1700 }).expect(200)).body;
    expect(edit).toMatchObject({ status: 'live', price: '1700.00', texts: { en: { name: 'Reed Basket' } }, waitingEdit: { texts: { en: { name: 'Big Basket' } } } });
    expect((await page(p.slug)).body).toMatchObject({ name: { en: 'Reed Basket' }, price: '1700.00' });
    const inList = async () => (await seller.call('get', '/seller/products?size=100&status=live')).body.items.find((x: any) => x.id === p.id);
    expect(await inList()).toMatchObject({ categoryId: cat.baskets, lastCheck: { kind: 'edit', status: 'waiting' }, variants: [{ stock: 20, reserved: 0 }] });
    const first = await checkOf(p.id);
    await seller.call('patch', path).send({ texts: { en: { name: 'Huge Basket', description: 'New' } } }).expect(200);
    expect((await admin.call('post', `/admin/product-checks/${first.id}/approve`).expect(409)).body.status).toBe('replaced');
    const second = await checkOf(p.id);
    await admin.call('post', `/admin/product-checks/${second.id}/reject`).send({ reason: 'Wrong name' }).expect(200);
    expect((await seller.call('get', path)).body).toMatchObject({ status: 'live', waitingEdit: null, lastCheck: { status: 'rejected', reason: 'Wrong name' } });
    await seller.call('patch', path).send({ texts: { en: { name: 'Huge Basket', description: 'New' } } }).expect(200);
    await admin.call('post', `/admin/product-checks/${(await checkOf(p.id)).id}/approve`).expect(200);
    const after = (await page(p.slug).expect(200)).body;
    expect(after.name).toEqual({ en: 'Huge Basket' });
    await expect(w.db.query(`UPDATE products SET slug = 'x' WHERE id = $1`, [p.id])).rejects.toThrow(/never changes/);
    // Hiding first is not a way around the check.
    await seller.call('post', `${path}/hide`).expect(200);
    await page(p.slug).expect(404);
    expect((await seller.call('patch', path).send({ categoryId: cat.masks }).expect(200)).body).toMatchObject({ categoryId: cat.baskets, waitingEdit: { categoryId: cat.masks } });
    expect((await seller.call('post', `${path}/take-back`).expect(200)).body).toMatchObject({ status: 'hidden', waitingEdit: null });
    await seller.call('post', `${path}/show`).expect(200);
    await page(p.slug).expect(200);
  });

  it('rejects with a reason, and takes a live product down', async () => {
    const id = await draft();
    await seller.call('post', `/seller/products/${id}/submit`).expect(200);
    const c = await checkOf(id);
    await admin.call('post', `/admin/product-checks/${c.id}/reject`).send({}).expect(400);
    await admin.call('post', `/admin/product-checks/${c.id}/reject`).send({ reason: 'Photo is not clear' }).expect(200);
    expect((await seller.call('get', `/seller/products/${id}`)).body).toMatchObject({ status: 'rejected', reason: 'Photo is not clear' });
    await seller.call('patch', `/seller/products/${id}`).send({ texts: { en: { name: 'Better Basket' } } }).expect(200);
    await seller.call('post', `/seller/products/${id}/submit`).expect(200);
    await admin.call('post', `/admin/product-checks/${(await checkOf(id)).id}/approve`).expect(200);
    const { slug: s } = (await seller.call('get', `/seller/products/${id}`)).body;
    await seller.call('post', `/admin/products/${id}/take-down`).send({ reason: 'x' }).expect(403);
    await admin.call('post', `/admin/products/${id}/take-down`).send({ reason: 'Not allowed' }).expect(204);
    await page(s).expect(404);
    await seller.call('post', `/seller/products/${id}/show`).expect(409);
  });

  it('asks for ingredients and shelf life for food (PRD-08), and refuses restricted categories (PRD-09)', async () => {
    const id = await draft({ categoryId: cat.sweets });
    expect((await seller.call('post', `/seller/products/${id}/submit`).expect(422)).body.code).toBe('FOOD_DETAILS_MISSING');
    await seller.call('patch', `/seller/products/${id}`).send({ ingredients: 'Rice, coconut, jaggery', shelfLife: '2 weeks' }).expect(200);
    await seller.call('post', `/seller/products/${id}/submit`).expect(200);
    expect((await seller.call('patch', `/seller/products/${id}`).send({ shelfLife: null }).expect(422)).body.code).toBe('FOOD_DETAILS_MISSING');
    await seller.call('post', '/seller/products').send(basket({ categoryId: cat.handicrafts })).expect(400);
    const p = await live({ categoryId: cat.pottery });
    await w.db.query('UPDATE categories SET is_restricted = true WHERE id = $1', [cat.pottery]);
    await page(p.slug).expect(404);
    await seller.call('post', '/seller/products').send(basket({ categoryId: cat.pottery })).expect(400);
    await w.db.query('UPDATE categories SET is_restricted = false WHERE id = $1', [cat.pottery]);
  });

  it('gives each option its own stock and price, and keeps them when options change (PRD-05)', async () => {
    const p = await live({ optionName: 'Size', discountPrice: 1400, variants: [{ name: 'Small', stock: 3 }, { name: 'Large', stock: 2, price: 2500 }] });
    expect((await page(p.slug)).body).toMatchObject({ fromPrice: '1400.00', maxQty: 5, options: [{ name: 'Small', price: '1400.00', stock: 3 }, { name: 'Large', price: '2500.00', stock: 2 }] });
    const path = `/seller/products/${p.id}`;
    expect((await seller.call('patch', path).send({ variants: [{ id: p.variants[0].id, name: 'Small', stock: 99 }] }).expect(400)).body.code).toBe('STOCK_NEEDS_REASON');
    const next = (await seller.call('patch', path).send({ variants: [{ name: 'Medium', stock: 4 }, { name: 'small' }] }).expect(200)).body;
    expect(next.variants).toMatchObject([{ name: 'Medium', stock: 4 }, { id: p.variants[0].id, name: 'small', stock: 3 }]);
    await seller.call('patch', path).send({ variants: [{ id: p.variants[1].id, name: 'Large' }] }).expect(400);
    await seller.call('patch', path).send({ tiersEnabled: true, tiers: [{ minQty: 10, unitPrice: 1300 }] }).expect(200);
    expect((await seller.call('patch', path).send({ price: 1200, discountPrice: null }).expect(422)).body.code).toBe('TIER_PRICE');
    expect((await seller.call('patch', path).send({ price: null }).expect(400)).body.code).toBe('INVALID_INPUT');
  });

  it('records stock changes and warns once when the stock is low (INV-02 to INV-04)', async () => {
    const p = await live();
    const path = `/seller/products/${p.id}/stock`;
    const set = (stock: number, reason = 'Sold at the fair') => seller.call('put', `${path}/${p.variants[0].id}`).send({ stock, reason });
    await set(5).expect(200);
    await set(1, '').expect(400);
    await set(-1).expect(400);
    expect(await events(seller)).not.toContain('product.low_stock');
    await set(4).expect(200);
    await set(3).expect(200);
    expect((await events(seller)).filter((e: string) => e === 'product.low_stock')).toHaveLength(1);
    await set(0).expect(200);
    expect((await page(p.slug)).body.availability).toMatchObject({ canOrder: false, soldOut: true });
    const mine = async (q = '') => (await seller.call('get', `/seller/products?size=100${q}`).expect(200)).body;
    expect((await mine('&stock=low')).items.map((x: any) => x.id)).toEqual([p.id]);
    expect(await mine()).toMatchObject({ counts: { low: 1 } });
    const h = (await seller.call('get', path).expect(200)).body;
    expect(h).toMatchObject({ total: 5, items: [{ change: -3, stockAfter: 0, reason: 'Sold at the fair', changedBy: 'Village Craft House' }, {}, {}, {}, { change: 20, reason: 'First stock' }] });
    await Promise.all([set(10), set(7), set(9)]);
    const add = (change: number) => seller.call('put', `${path}/${p.variants[0].id}`).send({ change, reason: 'New stock' });
    await set(10).expect(200);
    await Promise.all([add(5), add(-2), add(4)]);
    expect((await seller.call('get', `/seller/products/${p.id}`)).body.variants[0].stock).toBe(17);
    expect((await add(-18).expect(409)).body.code).toBe('STOCK_IMPOSSIBLE');
    await seller.call('put', `${path}/${p.variants[0].id}`).send({ stock: 1, change: 1, reason: 'x' }).expect(400);
    await seller.call('put', `${path}/${p.variants[0].id}`).send({ reason: 'x' }).expect(400);
    const [{ sum }] = await w.db.query('SELECT sum(change)::int AS sum FROM stock_movements WHERE variant_id = $1', [p.variants[0].id]);
    expect((await seller.call('get', `/seller/products/${p.id}`)).body.variants[0].stock).toBe(sum);
  });

  it('allows only the products of the plan, also when two are sent together (SUB-03)', async () => {
    const { seller: u, businessId } = await newSeller('Limit Shop');
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) ids.push(await draft({}, u));
    await w.db.query(`UPDATE subscription_plans SET product_limit = 2 WHERE name = 'standard'`);
    try {
      await u.call('post', `/seller/products/${ids[0]}/submit`).expect(200);
      const both = await Promise.all([1, 2].map((i) => u.call('post', `/seller/products/${ids[i]}/submit`)));
      expect(both.map((r) => r.status).sort()).toEqual([200, 403]);
      expect((await u.call('post', `/seller/products/${ids[3]}/submit`).expect(403)).body).toMatchObject({ code: 'PRODUCT_LIMIT', limit: 2 });
      await u.call('post', `/seller/products/${ids[0]}/take-back`).expect(200);
      await u.call('post', `/seller/products/${ids[3]}/submit`).expect(200);
      expect((await u.call('get', '/seller/products')).body).toMatchObject({ total: 4, active: 2, limit: 2 });
    } finally { await w.db.query(`UPDATE subscription_plans SET product_limit = 10 WHERE name = 'standard'`); }
    expect(businessId).toBeTruthy();
  });

  it('keeps sellers away from each other, and staff from their own products', async () => {
    const other = (await newSeller('Other Shop')).seller;
    const id = await draft();
    for (const [m, x] of [['get', ''], ['patch', ''], ['delete', ''], ['post', '/submit'], ['post', '/hide'], ['get', '/stock']] as const) await other.call(m, `/seller/products/${id}${x}`).send(m === 'patch' ? { price: 1 } : undefined).expect(404);
    const mine = await draft({}, other);
    await other.call('patch', `/seller/products/${mine}`).send({ images: [(await photo(seller, id)).id] }).expect(400);
    await (await w.user('No shop')).call('get', '/seller/products').expect(404);
    await other.call('post', `/seller/products/${mine}/submit`).expect(200);
    await w.db.query(`INSERT INTO user_roles VALUES ($1, 'admin')`, [other.id]);
    expect((await other.call('post', `/admin/product-checks/${(await checkOf(mine)).id}/approve`).expect(403)).body.code).toBe('OWN_PRODUCT');
  });

  it('searches in three languages, filters and sorts (SRC-01 to SRC-03)', async () => {
    const { seller: u, slug: shop } = await newSeller('Search Shop');
    await u.call('patch', '/seller/store').send({ townId: 101 }).expect(400); // a town of another district
    await u.call('patch', '/seller/store').send({ townId: towns[0].id }).expect(200);
    const ok = { ingredients: 'x', shelfLife: '1 week' };
    const a = await live({ texts: { en: { name: 'Palm Tray 100%' }, ta: { name: 'பனை தட்டு' } }, price: 900 }, u);
    const b = await live({ texts: { si: { name: 'කළු දොදොල්' } }, categoryId: cat.sweets, price: 1200, discountPrice: 1000, availability: { type: 'pre-order', days: 3 }, ...ok }, u);
    const c = await live({ texts: { en: { name: 'Festive Kokis' } }, categoryId: cat.snacks, price: 2000, variants: [{ stock: 0 }], ...ok }, u);
    const s = (q: string) => search(`store=${shop}&${q}`);
    expect(b.slug).toMatch(/^product-\d+$/);
    expect(await s('')).toEqual([c.id, b.id, a.id]);
    expect(await s('sort=price-low')).toEqual([a.id, b.id, c.id]);
    expect(await s('sort=price-high')).toEqual([c.id, b.id, a.id]);
    expect(await s(`q=${encodeURIComponent('දොදොල්')}`)).toEqual([b.id]);
    expect(await s(`q=${encodeURIComponent('தட்டு')}`)).toEqual([a.id]);
    expect(await s(`q=${encodeURIComponent('100%')}`)).toEqual([a.id]);
    expect(await s('q=search%20kokis')).toEqual([c.id]);
    expect(await s('category=food')).toEqual([c.id, b.id]);
    expect(await s('category=sweets')).toEqual([b.id]);
    expect(await s('minPrice=950&maxPrice=1100')).toEqual([b.id]);
    expect(await s('availability=in-stock')).toEqual([a.id]);
    expect(await s('availability=order-ahead')).toEqual([b.id]);
    expect(await s('availability=on-sale')).toEqual([b.id]);
    expect(await s(`townId=${towns[0].id}&districtId=7`)).toHaveLength(3);
    expect(await s('districtId=1')).toEqual([]);
    expect(await s(`q=${encodeURIComponent("'; DROP TABLE products; --")}`)).toEqual([]);
    await w.http().get('/api/products?sort=evil').expect(400);
    const second = (await w.http().get(`/api/products?store=${shop}&size=1&page=2`)).body;
    expect(second).toMatchObject({ total: 3, items: [{ id: b.id }] });
    expect((await w.http().get(`/api/products?store=${shop}&page=9`)).body).toMatchObject({ total: 3, items: [] });
    expect((await w.http().get(`/api/products/${b.slug}/related`).expect(200)).body.map((x: any) => x.id)).toContain(c.id);
    await u.call('patch', '/seller/store').send({ isClosed: true }).expect(200);
    expect(await s('availability=in-stock')).toEqual([]);
    expect((await page(a.slug).expect(200)).body.availability.canOrder).toBe(false);
  });

  it('tells the website what it needs for product cards and district pages (SRC-04, PRD-12)', async () => {
    const p = await live({ tiers: [{ minQty: 10, unitPrice: 1200 }], tiersEnabled: true });
    const card = (await w.http().get(`/api/products?store=${slug}&size=100`).expect(200)).body.items.find((x: any) => x.id === p.id);
    expect(card).toMatchObject({ rule: { type: 'in-stock' }, bestLevel: { minQty: 10, unitPrice: '1200.00', percentOff: 20 }, soldCount: 0 });
    const area = (await w.http().get('/api/products/areas').expect(200)).body.find((a: any) => a.districtId === 7 && a.subcategory === 'baskets');
    expect(area).toMatchObject({ category: 'handicrafts' });
    expect(area.products).toBe((await w.http().get('/api/products?districtId=7&category=baskets')).body.total);
    const line = (n: number) => w.http().post('/api/cart/quote').send({ items: [{ variantId: p.variants[0].id, quantity: n }] }).expect(200).then((r) => r.body.parcels[0].items[0].nextLevel);
    expect(await line(7)).toEqual({ minQty: 10, unitPrice: '1200.00', percentOff: 20, more: 3 });
    expect(await line(10)).toBeNull();
  });

  it('filters shops, and shows how a shop delivers', async () => {
    const shops = (q: string) => w.http().get(`/api/stores?size=100&${q}`).expect(200).then((r) => r.body.items.map((s: any) => s.slug));
    const district = (await w.http().get('/api/places')).body.find((x: any) => x.districts.some((d: any) => d.id === 7));
    expect(await shops(`provinceId=${district.id}&badge=identity`)).toContain(slug);
    expect(await shops(`provinceId=${district.id + 1}`)).not.toContain(slug);
    expect(await shops('badge=business')).not.toContain(slug);
    await w.http().get('/api/stores?badge=gold').expect(400);
    await seller.call('put', '/seller/delivery').send({ own: { enabled: true, areas: [{ districtId: 7, charge: 200, time: '1 day' }], freeAbove: 5000 }, courier: { enabled: false, courierIds: [] }, pickup: { enabled: true } }).expect(200);
    expect((await w.http().get(`/api/stores/${slug}/delivery`).expect(200)).body).toEqual({ own: { enabled: true, freeAbove: '5000.00', areas: [{ districtId: 7, charge: '200.00', time: '1 day' }] }, couriers: [], pickup: true });
    await w.http().get('/api/stores/no-such-shop/delivery').expect(404);
    expect((await w.http().get(`/api/stores/${slug}`)).body).toMatchObject({ qrCode: expect.any(String), since: expect.any(String) });
  });

  it('hides products when the shop is hidden, and saves favourites (SRC-05, SEL-13)', async () => {
    const { seller: u, nic } = await newSeller('Favourite Shop');
    const p = await live({}, u);
    const nimal = await w.user('Nimal');
    await nimal.call('put', `/me/favourites/${p.id}`).expect(204);
    await nimal.call('put', `/me/favourites/${p.id}`).expect(204);
    expect((await nimal.call('get', '/me/favourites')).body.map((x: any) => x.id)).toEqual([p.id]);
    await w.http().get('/api/me/favourites').expect(401);
    await admin.call('post', `/admin/documents/${nic}/reject`).send({ reason: 'Expired' }).expect(200);
    await page(p.slug).expect(404);
    expect((await nimal.call('get', '/me/favourites')).body).toEqual([]);
    await nimal.call('put', `/me/favourites/${await draft()}`).expect(404);
    await nimal.call('delete', `/me/favourites/${p.id}`).expect(204);
  });

  it('removes a product but keeps it in the database, and deletes only unused photos (PRD-01)', async () => {
    const p = await live();
    const path = `/seller/products/${p.id}`;
    const [unused, asked] = [await photo(seller, p.id), await photo(seller, p.id)];
    await seller.call('patch', path).send({ images: [asked.id] }).expect(200);
    await w.db.query(`UPDATE product_images SET created_at = now() - interval '2 days' WHERE product_id = $1`, [p.id]);
    const deleted = await w.app.get(ProductsRepository).deleteUnusedImages();
    expect(deleted).toHaveLength(1);
    expect(unused.url).toContain(deleted[0]);
    await seller.call('delete', path).expect(204);
    await seller.call('get', path).expect(404);
    await page(p.slug).expect(404);
    expect(await w.db.query('SELECT 1 FROM products WHERE id = $1', [p.id])).toHaveLength(1);
    expect(await checkOf(p.id)).toBeUndefined();
  });
});
