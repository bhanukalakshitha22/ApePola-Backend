import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Part 2: products, photos, options, stock, quantity prices, checks by an administrator, and favourites. */
export class Products1766707200000 implements MigrationInterface {
  name = 'Products1766707200000';
  async up(q: QueryRunner) {
    await q.query(`
ALTER TABLE categories ADD needs_food_details boolean NOT NULL DEFAULT false;
UPDATE categories SET needs_food_details = true WHERE slug IN ('food','spices','dairy');
ALTER TABLE stores ADD town_id int REFERENCES towns;

CREATE TABLE products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number int GENERATED ALWAYS AS IDENTITY (START WITH 1001) UNIQUE,
  store_id uuid NOT NULL REFERENCES stores, category_id uuid NOT NULL REFERENCES categories, slug text UNIQUE,
  unit text NOT NULL, price numeric(12,2) NOT NULL CHECK (price > 0), discount_price numeric(12,2) CHECK (discount_price > 0 AND discount_price < price),
  min_qty int NOT NULL CHECK (min_qty >= 1), max_qty int NOT NULL, option_name text, tiers_enabled boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','waiting','live','hidden','rejected')), status_reason text,
  ingredients text, shelf_life text, search_text text NOT NULL DEFAULT '', published_at timestamptz, removed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (max_qty >= min_qty), CHECK (status NOT IN ('live','hidden') OR slug IS NOT NULL), CHECK (status <> 'rejected' OR status_reason IS NOT NULL));
CREATE INDEX ON products (store_id) WHERE removed_at IS NULL;
CREATE INDEX ON products (category_id) WHERE status = 'live' AND removed_at IS NULL;
CREATE INDEX ON products (published_at DESC) WHERE status = 'live' AND removed_at IS NULL;
CREATE FUNCTION keep_product_link() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN
  IF OLD.slug IS NOT NULL AND NEW.slug IS DISTINCT FROM OLD.slug THEN
    RAISE EXCEPTION 'A product link never changes (PRD-19)'; END IF; RETURN NEW; END $f$;
CREATE TRIGGER keep_product_link BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION keep_product_link();

CREATE TABLE product_translations (
  product_id uuid NOT NULL REFERENCES products, language text NOT NULL CHECK (language IN ('en','si','ta')),
  name text NOT NULL, description text NOT NULL, PRIMARY KEY (product_id, language));
CREATE TABLE product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), product_id uuid NOT NULL REFERENCES products, file_key text NOT NULL, position int,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON product_images (product_id);
CREATE TABLE product_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), product_id uuid NOT NULL REFERENCES products, kind text NOT NULL CHECK (kind IN ('new','edit')),
  category_id uuid NOT NULL REFERENCES categories, new_values jsonb NOT NULL,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','approved','rejected','withdrawn','replaced')), reason text,
  reviewed_by uuid REFERENCES users, reviewed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'rejected' OR reason IS NOT NULL));
CREATE UNIQUE INDEX one_waiting_change ON product_changes (product_id) WHERE status = 'waiting';
CREATE INDEX ON product_changes (status, created_at);
CREATE INDEX ON product_changes (product_id, created_at DESC);

CREATE TABLE product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), product_id uuid NOT NULL REFERENCES products, name text, price numeric(12,2) CHECK (price > 0),
  stock int NOT NULL DEFAULT 0 CHECK (stock >= 0), low_stock_level int NOT NULL DEFAULT 0 CHECK (low_stock_level >= 0),
  position int NOT NULL DEFAULT 0, removed_at timestamptz);
CREATE UNIQUE INDEX one_option_name ON product_variants (product_id, lower(coalesce(name, ''))) WHERE removed_at IS NULL;
CREATE TABLE stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), variant_id uuid NOT NULL REFERENCES product_variants, user_id uuid REFERENCES users,
  change int NOT NULL CHECK (change <> 0), stock_after int NOT NULL, reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON stock_movements (variant_id, created_at DESC);
CREATE TABLE price_tiers (
  product_id uuid NOT NULL REFERENCES products, min_qty int NOT NULL CHECK (min_qty > 1), unit_price numeric(12,2) NOT NULL CHECK (unit_price > 0),
  PRIMARY KEY (product_id, min_qty));
CREATE TABLE product_availability (
  product_id uuid PRIMARY KEY REFERENCES products, type text NOT NULL CHECK (type IN ('in-stock','weekly','made-to-order','notice','season','pre-order')),
  days int, notice_hours int, harvest_weekdays int[], season_from_month int, season_to_month int,
  CHECK (type <> 'weekly' OR cardinality(harvest_weekdays) > 0), CHECK (type NOT IN ('made-to-order','pre-order') OR days >= 1),
  CHECK (type <> 'notice' OR notice_hours >= 1), CHECK (type <> 'season' OR (season_from_month BETWEEN 1 AND 12 AND season_to_month BETWEEN 1 AND 12)));
CREATE TABLE favourites (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, product_id uuid NOT NULL REFERENCES products, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, product_id));
`);
  }
  async down(q: QueryRunner) {
    await q.query(`DROP TABLE favourites, product_availability, price_tiers, stock_movements, product_variants, product_changes, product_images, product_translations, products;
      DROP FUNCTION keep_product_link; ALTER TABLE stores DROP town_id; ALTER TABLE categories DROP needs_food_details;`);
  }
}
