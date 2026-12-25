import { DataSource } from 'typeorm';
import { env } from '../config/env.js';
import { StorageService } from '../services/storage/storage.service.js';
import { AccountsAndSellers1766620800000 } from './migrations/1766620800000-accounts-and-sellers.js';
import { Products1766707200000 } from './migrations/1766707200000-products.js';
import { Orders1766793600000 } from './migrations/1766793600000-orders.js';
import { Payments1766880000000 } from './migrations/1766880000000-payments.js';
import { Wholesale1766966400000 } from './migrations/1766966400000-wholesale.js';
import { ReviewsReturnsSupport1767052800000 } from './migrations/1767052800000-reviews-returns-support.js';
import categories from './seeds/categories.json' with { type: 'json' };
import places from './seeds/places.json' with { type: 'json' };

/** Creates or updates the tables, then adds places, categories and plans. Safe to run again. */
export async function migrate(url = env.DATABASE_URL) {
  const db = await new DataSource({ type: 'postgres', url, migrations: [AccountsAndSellers1766620800000, Products1766707200000, Orders1766793600000, Payments1766880000000, Wholesale1766966400000, ReviewsReturnsSupport1767052800000] }).initialize();
  try {
    const done = await db.runMigrations({ transaction: 'each' });
    await db.transaction(async (m) => {
      let d = 0;
      for (const [i, p] of places.entries()) {
        await m.query(`INSERT INTO provinces VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`, [i + 1, p.en, p.si, p.ta]);
        for (const x of p.districts) {
          d++;
          await m.query(`INSERT INTO districts VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`, [d, i + 1, x.slug, x.en, x.si, x.ta]);
          for (const [k, t] of x.towns.entries()) await m.query(`INSERT INTO towns VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`, [d * 100 + k + 1, d, t.en, t.si, t.ta]);
        }
      }
      const add = `INSERT INTO categories (parent_id, slug, name_en, name_si, name_ta, position, needs_food_details, is_fresh) VALUES ((SELECT id FROM categories WHERE slug = $1),$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`;
      for (const [i, c] of categories.entries()) {
        await m.query(add, [null, c.slug, c.en, c.si, c.ta, i, !!c.food, !!c.fresh]);
        for (const [k, s] of c.children.entries()) await m.query(add, [c.slug, s.slug, s.en, s.si, s.ta, k, false, false]);
      }
      // An administrator can change the price later, so an existing plan is never overwritten (SUB-02).
      await m.query(`INSERT INTO subscription_plans (name, monthly_price, product_limit, has_b2b) VALUES ('standard',0,10,false),('business',2000,15,true) ON CONFLICT DO NOTHING`);
    });
    return done.length;
  } finally {
    await db.destroy();
  }
}

if (import.meta.main) {
  console.log(`Database ready. New migrations: ${await migrate()}`);
  await new StorageService().prepare();
  console.log('File storage ready.');
}
