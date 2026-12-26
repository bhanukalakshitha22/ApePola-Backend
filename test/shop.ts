import { type World, putFile } from './helpers.js';

export type User = Awaited<ReturnType<World['user']>>;

/** An administrator, and quick ways to make shops and live products. */
export async function shopKit(w: World) {
  const admin = await w.user('Dilani', 'admin');
  const tree = (await w.http().get('/api/categories')).body;
  const cat: Record<string, string> = Object.fromEntries(tree.flatMap((c: any) => [[c.slug, c.id], ...c.children.map((s: any) => [s.slug, s.id])]));

  async function newSeller(name: string, districtId = 7) {
    const u = await w.user(name);
    await u.call('put', '/seller/application').send({ kind: 'individual', businessName: name, ownerName: 'Kumari Perera', nicNumber: '856543210V', districtId,
      shop: { name, categoryIds: [cat.handicrafts], pickup: { name: 'Home', address: 'Kuruwita', districtId }, bankAccount: { bank: 'BOC', branch: 'R', accountName: 'Kumari', accountNumber: '12345678' } } }).expect(200);
    for (const t of ['nic', 'bank_proof']) await u.call('post', '/seller/application/documents').send({ type: t, fileKey: await putFile(u) }).expect(200);
    const { id } = (await u.call('post', '/seller/application/submit').send({ acceptTerms: true }).expect(200)).body;
    const b = (await admin.call('post', `/admin/sellers/${id}/start-review`).expect(200)).body;
    await admin.call('post', `/admin/documents/${b.documentIds.nic}/approve`).expect(200);
    const done = (await admin.call('post', `/admin/sellers/${id}/approve`).expect(200)).body;
    return { seller: u, slug: done.shop.slug as string, nic: b.documentIds.nic as string, businessId: id as string };
  }
  const basket = (x = {}) => ({ texts: { en: { name: 'Reed Basket', description: 'Woven by hand' }, si: { name: 'පන් කූඩය', description: '' } }, categoryId: cat.baskets, unit: 'piece', price: 1500, variants: [{ stock: 20, lowStockLevel: 5 }], ...x });
  const photo = async (u: User, id: string) => (await u.call('post', `/seller/products/${id}/images`).send({ fileKey: await putFile(u) }).expect(201)).body as { id: string; url: string };
  async function draft(x: object, u: User) {
    const p = (await u.call('post', '/seller/products').send(basket(x)).expect(201)).body;
    await u.call('patch', `/seller/products/${p.id}`).send({ images: [(await photo(u, p.id)).id] }).expect(200);
    return p.id as string;
  }
  const checkOf = async (id: string) => (await admin.call('get', '/admin/product-checks?size=100').expect(200)).body.items.find((c: any) => c.productId === id);
  async function live(x: object, u: User) {
    const id = await draft(x, u);
    await u.call('post', `/seller/products/${id}/submit`).expect(200);
    await admin.call('post', `/admin/product-checks/${(await checkOf(id)).id}/approve`).expect(200);
    return (await u.call('get', `/seller/products/${id}`).expect(200)).body;
  }
  return { admin, cat, newSeller, basket, photo, draft, checkOf, live };
}
