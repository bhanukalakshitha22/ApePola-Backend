import { randomBytes } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module.js';
import { isProduction } from './config/env.js';
import sample from './database/seeds/sample.json' with { type: 'json' };

// Fills an empty development database with 10 invented shops and their products, to see the website with content:  npm run sample-data
// The products have no photos, so nothing is sent to the file storage. Nobody can log in to these shops.
if (isProduction) {
  console.error('Sample shops are only for development.');
  process.exit(1);
}
const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
const db = app.get(DataSource);
const base = (x: string) => x.toLowerCase().normalize('NFKD').replace(/[()\p{M}]/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const [{ n }] = await db.query('SELECT count(*)::int AS n FROM stores');
if (n) console.error(`Nothing changed: this database already has ${n} shop(s).`);
else {
  await db.transaction(async (m) => {
    const one = async (sql: string, params: unknown[]): Promise<string> => (await m.query(sql, params))[0].id;
    const district = (name: string) => one('SELECT id FROM districts WHERE name_en = $1', [name]);
    const couriers = new Map<string, string>();
    for (const c of sample.couriers) {
      const provinces = c.provinces && (await m.query('SELECT id FROM provinces WHERE name_en = ANY ($1)', [c.provinces])).map((p: { id: number }) => p.id);
      couriers.set(c.id, await one(`INSERT INTO couriers (name, same_district_charge, same_province_charge, islandwide_charge, same_district_time, same_province_time, islandwide_time, province_ids)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [c.name, ...c.charges, ...c.times, provinces]));
    }
    let position = 0;
    for (const s of sample.shops) {
      const at = await district(s.district);
      const [town] = await m.query('SELECT id FROM towns WHERE name_en = $1 AND district_id = $2', [s.town, at]);
      const owner = await one(`INSERT INTO users (name, email, password_hash) VALUES ($1, $2, 'no login') RETURNING id`, [s.owner, `${s.id}@sample.invalid`]);
      const business = await one(`INSERT INTO businesses (owner_user_id, district_id, kind, name, owner_name, nic_number, br_number, status, terms_version, terms_accepted_at, submitted_at)
        VALUES ($1,$2,$3,$4,$5,'SAMPLE',$6,'approved','sample',now(),now()) RETURNING id`, [owner, at, s.badge === 'business' ? 'registered' : 'individual', s.name, s.owner, s.badge === 'business' ? 'SAMPLE' : null]);
      await m.query(`INSERT INTO subscriptions (business_id, plan_id, price_paid) SELECT $1, id, 0 FROM subscription_plans WHERE name = 'standard'`, [business]);
      const store = await one(`INSERT INTO stores (business_id, district_id, town_id, slug, qr_code, name, description, badge, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true) RETURNING id`,
        [business, at, town?.id ?? null, base(s.name), randomBytes(8).toString('hex'), s.name, JSON.stringify(s.story), s.badge]);
      for (const p of s.pickups) await m.query('INSERT INTO pickup_locations (store_id, district_id, name, address) VALUES ($1,$2,$3,$4)', [store, await district(p.district), p.name, p.address]);
      await m.query('INSERT INTO store_delivery_settings (store_id, own_enabled, free_above, courier_enabled, pickup_enabled) VALUES ($1,$2,$3,$4,$5)', [store, s.own.enabled, s.own.freeOver, s.couriers.length > 0, s.pickup]);
      for (const a of s.own.areas) await m.query('INSERT INTO store_delivery_areas (store_id, district_id, charge, time_text) VALUES ($1,$2,$3,$4)', [store, await district(a.district), a.fee, a.eta]);
      for (const c of s.couriers) await m.query('INSERT INTO store_couriers (store_id, courier_id) VALUES ($1,$2)', [store, couriers.get(c)]);

      for (const p of s.products) {
        const text = [...Object.values(p.name), ...Object.values(p.description)].join(' ').toLowerCase();
        const [{ id, number }] = await m.query(`INSERT INTO products (store_id, category_id, unit, price, discount_price, min_qty, max_qty, option_name, tiers_enabled, search_text)
          VALUES ($1,(SELECT id FROM categories WHERE slug = $2),$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id, number`, [store, p.category, p.unit, p.price, p.discountPrice, p.minQty, p.maxQty, p.optionName, p.tiers.length > 0, text]);
        await m.query(`UPDATE products SET slug = $2, status = 'live', published_at = now() WHERE id = $1`, [id, `${base(p.name.en)}-${number}`]);
        for (const [l, name] of Object.entries(p.name)) await m.query('INSERT INTO product_translations (product_id, language, name, description) VALUES ($1,$2,$3,$4)', [id, l, name, (p.description as Record<string, string>)[l] ?? '']);
        for (const [i, option] of (p.options.length ? p.options : [null]).entries())
          await m.query('INSERT INTO product_variants (product_id, name, stock, position) VALUES ($1,$2,$3,$4)', [id, option, Math.ceil(p.stock / Math.max(p.options.length, 1)), i]);
        for (const [min, price] of p.tiers) await m.query('INSERT INTO price_tiers (product_id, min_qty, unit_price) VALUES ($1,$2,$3)', [id, min, price]);
        const a = p.availability;
        await m.query('INSERT INTO product_availability (product_id, type, days, notice_hours, harvest_weekdays, season_from_month, season_to_month) VALUES ($1,$2,$3,$4,$5,$6,$7)', [id, a.type, a.days, a.noticeHours, a.harvestWeekdays, a.season?.[0] ?? null, a.season?.[1] ?? null]);
        if (p.featured) await m.query('INSERT INTO featured_products (product_id, position) VALUES ($1,$2)', [id, position++]);
      }
    }
  });
  console.log(`Added ${sample.shops.length} sample shops with ${sample.shops.reduce((sum, s) => sum + s.products.length, 0)} products.`);
}
// The papers of the invented owners count as checked. Without them, a shop would not come back after its owner was suspended.
// Runs every time, so it also repairs sample shops that you got before.
await db.query(`INSERT INTO business_documents (business_id, type, file_key, status, reviewed_at)
  SELECT b.id, t.type, 'sample/no-file', 'approved', now() FROM businesses b CROSS JOIN (VALUES ('nic'), ('br')) t(type)
  WHERE b.nic_number = 'SAMPLE' AND (t.type = 'nic' OR b.kind = 'registered') ON CONFLICT (business_id, type) DO NOTHING`);
// What they sell, from their products, so wholesale can match them with what other businesses need.
await db.query(`INSERT INTO business_categories (business_id, category_id)
  SELECT DISTINCT b.id, c.parent_id FROM businesses b JOIN stores s ON s.business_id = b.id JOIN products p ON p.store_id = s.id JOIN categories c ON c.id = p.category_id
  WHERE b.nic_number = 'SAMPLE' AND c.parent_id IS NOT NULL ON CONFLICT DO NOTHING`);
await app.close();
process.exit(0);
