import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Part 5: wholesale between businesses. ApePola keeps the records, and the businesses pay each other (D12). */
export class Wholesale1766966400000 implements MigrationInterface {
  name = 'Wholesale1766966400000';
  async up(q: QueryRunner) {
    await q.query(`
CREATE TABLE b2b_profiles (
  business_id uuid PRIMARY KEY REFERENCES businesses, type text NOT NULL DEFAULT 'other' CHECK (type IN ('shop','maker','farm','hotel','restaurant','retailer','exporter','other')), about text);
CREATE TABLE wholesale_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses, product_id uuid REFERENCES products, name text, unit text, production_days int NOT NULL CHECK (production_days BETWEEN 0 AND 365),
  monthly_capacity int CHECK (monthly_capacity > 0), customisation text, is_hidden boolean NOT NULL DEFAULT false, removed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (product_id IS NOT NULL OR (name IS NOT NULL AND unit IS NOT NULL)));
CREATE INDEX ON wholesale_offers (business_id) WHERE removed_at IS NULL;
CREATE UNIQUE INDEX one_offer_for_a_product ON wholesale_offers (product_id) WHERE removed_at IS NULL;
CREATE TABLE wholesale_price_tiers (offer_id uuid REFERENCES wholesale_offers, min_qty int CHECK (min_qty > 0), unit_price numeric(12,2) NOT NULL CHECK (unit_price > 0), PRIMARY KEY (offer_id, min_qty));
CREATE TABLE business_blocks (blocker_id uuid REFERENCES businesses, blocked_id uuid REFERENCES businesses, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (blocker_id, blocked_id), CHECK (blocker_id <> blocked_id));
CREATE INDEX ON business_blocks (blocked_id);

CREATE SEQUENCE requirement_number START WITH 1001;
CREATE TABLE buying_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number text NOT NULL UNIQUE DEFAULT 'BR-' || nextval('requirement_number'), business_id uuid NOT NULL REFERENCES businesses, category_id uuid NOT NULL REFERENCES categories, district_id int NOT NULL REFERENCES districts,
  item text NOT NULL, quantity numeric(12,3) NOT NULL CHECK (quantity > 0), unit text NOT NULL, frequency text NOT NULL CHECK (frequency IN ('once','daily','weekly','monthly')), target_price numeric(12,2) CHECK (target_price > 0), details text,
  closes_on date NOT NULL, closed_at timestamptz, matched_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON buying_requirements (business_id, created_at DESC);
CREATE INDEX ON buying_requirements (category_id, closes_on) WHERE closed_at IS NULL;
CREATE INDEX ON buying_requirements (created_at) WHERE matched_at IS NULL;

CREATE TABLE conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), buyer_id uuid NOT NULL REFERENCES businesses, supplier_id uuid NOT NULL REFERENCES businesses, subject text NOT NULL, requirement_id uuid REFERENCES buying_requirements,
  status text NOT NULL CHECK (status IN ('new_inquiry','negotiating','quoted','ordered','closed')), buyer_read_seq bigint NOT NULL DEFAULT 0, supplier_read_seq bigint NOT NULL DEFAULT 0,
  last_message_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (buyer_id, supplier_id), CHECK (buyer_id <> supplier_id));
CREATE INDEX ON conversations (supplier_id, last_message_at DESC);
CREATE INDEX ON conversations (buyer_id, last_message_at DESC);
CREATE TABLE messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), seq bigserial NOT NULL UNIQUE, conversation_id uuid NOT NULL REFERENCES conversations, sender_business_id uuid NOT NULL REFERENCES businesses, sender_user_id uuid NOT NULL REFERENCES users,
  kind text NOT NULL CHECK (kind IN ('text','requirement','inquiry','quotation','answer','order')), text text, product_id uuid REFERENCES products, ref_id uuid, created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX ON messages (conversation_id, seq);
CREATE TABLE message_files (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), message_id uuid NOT NULL REFERENCES messages, file_key text NOT NULL, name text NOT NULL, size_bytes int NOT NULL);
CREATE INDEX ON message_files (message_id);
CREATE TABLE business_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reporter_id uuid NOT NULL REFERENCES businesses, reported_id uuid NOT NULL REFERENCES businesses, conversation_id uuid REFERENCES conversations, reason text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','handling','closed')), handled_by uuid REFERENCES users, outcome text, created_at timestamptz NOT NULL DEFAULT now(), closed_at timestamptz,
  CHECK (reporter_id <> reported_id), CHECK (status <> 'handling' OR handled_by IS NOT NULL), CHECK (status <> 'closed' OR outcome IS NOT NULL));
CREATE UNIQUE INDEX one_open_report ON business_reports (reporter_id, reported_id) WHERE status <> 'closed';
CREATE TABLE requirement_matches (
  requirement_id uuid REFERENCES buying_requirements, business_id uuid REFERENCES businesses, conversation_id uuid REFERENCES conversations, notified_at timestamptz, not_interested_at timestamptz, PRIMARY KEY (requirement_id, business_id));
CREATE INDEX ON requirement_matches (business_id);

CREATE TABLE inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id uuid NOT NULL REFERENCES conversations, customisation text, needed_by date, delivery_district_id int NOT NULL REFERENCES districts, notes text, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON inquiries (conversation_id);
CREATE TABLE inquiry_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), inquiry_id uuid NOT NULL REFERENCES inquiries, position int NOT NULL, offer_id uuid REFERENCES wholesale_offers, name text NOT NULL, quantity numeric(12,3) NOT NULL CHECK (quantity > 0), unit text NOT NULL, target_price numeric(12,2) CHECK (target_price > 0));
CREATE INDEX ON inquiry_items (inquiry_id);
CREATE SEQUENCE quotation_number START WITH 1001;
CREATE TABLE quotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number text NOT NULL UNIQUE DEFAULT 'Q-' || nextval('quotation_number'), conversation_id uuid NOT NULL REFERENCES conversations, inquiry_id uuid REFERENCES inquiries,
  delivery_charge numeric(14,2) NOT NULL CHECK (delivery_charge >= 0), total numeric(14,2) NOT NULL CHECK (total > 0), production_days int NOT NULL CHECK (production_days BETWEEN 0 AND 365), payment_terms text NOT NULL, delivery_terms text NOT NULL, notes text, valid_until date NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','replaced','changes_asked','declined','accepted')), answer text, answered_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON quotations (conversation_id, created_at DESC);
CREATE UNIQUE INDEX one_open_quotation ON quotations (conversation_id) WHERE status = 'open';
CREATE TABLE quotation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quotation_id uuid NOT NULL REFERENCES quotations, position int NOT NULL, offer_id uuid REFERENCES wholesale_offers, name text NOT NULL, quantity numeric(12,3) NOT NULL CHECK (quantity > 0), unit text NOT NULL, unit_price numeric(12,2) NOT NULL CHECK (unit_price > 0));
CREATE INDEX ON quotation_items (quotation_id);

CREATE SEQUENCE wholesale_order_number START WITH 1001;
CREATE TABLE wholesale_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number text NOT NULL UNIQUE DEFAULT 'WO-' || nextval('wholesale_order_number'), quotation_id uuid NOT NULL UNIQUE REFERENCES quotations, buyer_id uuid NOT NULL REFERENCES businesses, supplier_id uuid NOT NULL REFERENCES businesses,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','in_production','ready','dispatched','delivered')), items jsonb NOT NULL, delivery_charge numeric(14,2) NOT NULL, total numeric(14,2) NOT NULL,
  production_days int NOT NULL, payment_terms text NOT NULL, delivery_terms text NOT NULL, notes text, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON wholesale_orders (buyer_id, created_at DESC);
CREATE INDEX ON wholesale_orders (supplier_id, created_at DESC);
CREATE TABLE wholesale_order_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES wholesale_orders, user_id uuid NOT NULL REFERENCES users, status text NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX ON wholesale_order_events (order_id, created_at);
CREATE TABLE business_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES wholesale_orders, by_business_id uuid NOT NULL REFERENCES businesses, about_business_id uuid NOT NULL REFERENCES businesses, rating int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  text text, reply text, replied_at timestamptz, hidden_at timestamptz, hidden_by uuid REFERENCES users, hidden_reason text, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (order_id, by_business_id));
CREATE INDEX ON business_reviews (about_business_id, created_at DESC);
`);
  }
  async down(q: QueryRunner) {
    await q.query(`DROP TABLE business_reviews, wholesale_order_events, wholesale_orders, quotation_items, quotations, inquiry_items, inquiries, requirement_matches, business_reports, message_files, messages, conversations, buying_requirements, business_blocks, wholesale_price_tiers, wholesale_offers, b2b_profiles;
      DROP SEQUENCE requirement_number, quotation_number, wholesale_order_number;`);
  }
}
