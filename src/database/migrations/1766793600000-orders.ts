import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Part 3: delivery settings, couriers, cart, promo codes, commission rates and orders. */
export class Orders1766793600000 implements MigrationInterface {
  name = 'Orders1766793600000';
  async up(q: QueryRunner) {
    await q.query(`
ALTER TABLE categories ADD is_fresh boolean NOT NULL DEFAULT false;
UPDATE categories SET is_fresh = true WHERE slug IN ('vegetables','dairy');
ALTER TABLE products ADD sold_count int NOT NULL DEFAULT 0 CHECK (sold_count >= 0);
ALTER TABLE product_variants ADD reserved int NOT NULL DEFAULT 0 CHECK (reserved >= 0), ADD CHECK (reserved <= stock);
ALTER TABLE pickup_locations ADD removed_at timestamptz;

CREATE TABLE couriers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE,
  same_district_charge numeric(12,2) CHECK (same_district_charge >= 0), same_province_charge numeric(12,2) CHECK (same_province_charge >= 0), islandwide_charge numeric(12,2) CHECK (islandwide_charge >= 0),
  same_district_time text, same_province_time text, islandwide_time text, province_ids int[], is_active boolean NOT NULL DEFAULT true);
CREATE TABLE store_couriers (store_id uuid NOT NULL REFERENCES stores, courier_id uuid NOT NULL REFERENCES couriers, PRIMARY KEY (store_id, courier_id));
CREATE TABLE store_delivery_settings (
  store_id uuid PRIMARY KEY REFERENCES stores, own_enabled boolean NOT NULL DEFAULT false, free_above numeric(12,2) CHECK (free_above > 0),
  courier_enabled boolean NOT NULL DEFAULT false, pickup_enabled boolean NOT NULL DEFAULT true);
CREATE TABLE store_delivery_areas (
  store_id uuid NOT NULL REFERENCES stores, district_id int NOT NULL REFERENCES districts, charge numeric(12,2) NOT NULL CHECK (charge >= 0), time_text text NOT NULL,
  PRIMARY KEY (store_id, district_id));

CREATE TABLE cart_items (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, variant_id uuid NOT NULL REFERENCES product_variants, quantity int NOT NULL CHECK (quantity >= 1),
  added_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, variant_id));

CREATE TABLE promo_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL UNIQUE CHECK (code = upper(code)), type text NOT NULL CHECK (type IN ('percent','fixed','free_delivery')),
  value numeric(12,2) NOT NULL, min_order numeric(12,2), usage_limit int CHECK (usage_limit > 0), per_user_limit int CHECK (per_user_limit > 0),
  starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL, is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at), CHECK (type <> 'percent' OR value BETWEEN 1 AND 100), CHECK (type <> 'fixed' OR value > 0));
CREATE TABLE commission_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), store_id uuid REFERENCES stores, order_limit numeric(12,2) NOT NULL,
  rate_up_to_limit numeric(5,2) NOT NULL CHECK (rate_up_to_limit BETWEEN 0 AND 100), rate_above_limit numeric(5,2) NOT NULL CHECK (rate_above_limit BETWEEN 0 AND 100),
  starts_at timestamptz NOT NULL DEFAULT now(), ends_at timestamptz, CHECK (ends_at > starts_at));
INSERT INTO commission_rates (order_limit, rate_up_to_limit, rate_above_limit) VALUES (5000, 8, 5);

CREATE SEQUENCE order_number START WITH 10001;
CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number text NOT NULL UNIQUE DEFAULT 'ORD-' || nextval('order_number'), request_key uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users, promo_code_id uuid REFERENCES promo_codes, district_id int REFERENCES districts,
  receiver_name text, receiver_phone text, address_line text, town text, note text,
  products_total numeric(12,2) NOT NULL, delivery_total numeric(12,2) NOT NULL, discount numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount >= 0), total numeric(12,2) NOT NULL CHECK (total >= 0),
  payment_method text NOT NULL CHECK (payment_method IN ('card','lankaqr','bank')), pay_before timestamptz, paid_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, request_key), CHECK (total = products_total + delivery_total - discount));
CREATE INDEX ON orders (user_id, created_at DESC);
CREATE INDEX ON orders (pay_before) WHERE paid_at IS NULL AND pay_before IS NOT NULL;
CREATE TABLE order_gifts (order_id uuid PRIMARY KEY REFERENCES orders, message text, hide_prices boolean NOT NULL);
CREATE TABLE promo_uses (order_id uuid PRIMARY KEY REFERENCES orders, promo_code_id uuid NOT NULL REFERENCES promo_codes, user_id uuid NOT NULL REFERENCES users);
CREATE INDEX ON promo_uses (promo_code_id, user_id);

CREATE TABLE suborders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number text NOT NULL UNIQUE, order_id uuid NOT NULL REFERENCES orders, store_id uuid NOT NULL REFERENCES stores,
  status text NOT NULL CHECK (status IN ('awaiting_payment','placed','preparing','ready_for_pickup','out_for_delivery','delivery_failed','delivered','completed','cancelled')),
  products_total numeric(12,2) NOT NULL, products_discount numeric(12,2) NOT NULL DEFAULT 0, delivery_charge numeric(12,2) NOT NULL, delivery_discount numeric(12,2) NOT NULL DEFAULT 0,
  commission_rate numeric(5,2) NOT NULL, commission numeric(12,2) NOT NULL, ready_by date NOT NULL,
  placed_at timestamptz, delivered_at timestamptz, return_until timestamptz, cancel_requested_at timestamptz, cancel_request_reason text, refund_due numeric(12,2) CHECK (refund_due >= 0),
  UNIQUE (order_id, store_id), CHECK (products_discount BETWEEN 0 AND products_total), CHECK (delivery_discount BETWEEN 0 AND delivery_charge));
CREATE INDEX ON suborders (store_id, placed_at DESC) WHERE placed_at IS NOT NULL;
CREATE INDEX ON suborders (placed_at) WHERE status = 'placed';
CREATE INDEX ON suborders (return_until) WHERE status = 'delivered';
CREATE TABLE order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), suborder_id uuid NOT NULL REFERENCES suborders, product_id uuid NOT NULL REFERENCES products, variant_id uuid NOT NULL REFERENCES product_variants,
  product_name jsonb NOT NULL, option_name text, unit text NOT NULL, quantity int NOT NULL CHECK (quantity >= 1),
  normal_price numeric(12,2) NOT NULL, unit_price numeric(12,2) NOT NULL, line_total numeric(12,2) NOT NULL, holds_stock boolean NOT NULL, is_fresh boolean NOT NULL,
  UNIQUE (suborder_id, variant_id), CHECK (line_total = unit_price * quantity));
CREATE INDEX ON order_items (product_id);
CREATE TABLE deliveries (
  suborder_id uuid PRIMARY KEY REFERENCES suborders, method text NOT NULL CHECK (method IN ('own','courier','pickup')), courier_id uuid REFERENCES couriers, pickup_location_id uuid REFERENCES pickup_locations,
  time_text text, tracking_number text, code text NOT NULL, failed_attempts int NOT NULL DEFAULT 0, ready_at timestamptz,
  proof_type text CHECK (proof_type IN ('code','photo','name')), proof_file_key text, received_by text,
  CHECK ((method = 'courier') = (courier_id IS NOT NULL)), CHECK ((method = 'pickup') = (pickup_location_id IS NOT NULL)));
CREATE TABLE suborder_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), suborder_id uuid NOT NULL REFERENCES suborders, user_id uuid REFERENCES users, status text NOT NULL, reason text, created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX ON suborder_events (suborder_id, created_at);
ALTER TABLE stock_movements ADD suborder_id uuid REFERENCES suborders;
`);
  }
  async down(q: QueryRunner) {
    await q.query(`ALTER TABLE stock_movements DROP suborder_id;
      DROP TABLE suborder_events, deliveries, order_items, suborders, promo_uses, order_gifts, orders, commission_rates, promo_codes, cart_items, store_delivery_areas, store_delivery_settings, store_couriers, couriers;
      DROP SEQUENCE order_number; ALTER TABLE pickup_locations DROP removed_at; ALTER TABLE product_variants DROP reserved; ALTER TABLE products DROP sold_count; ALTER TABLE categories DROP is_fresh;`);
  }
}
