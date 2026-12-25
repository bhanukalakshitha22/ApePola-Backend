import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Part 6: customer reviews, returns, custom orders, support tickets, and the content of the home page and policy pages. */
export class ReviewsReturnsSupport1767052800000 implements MigrationInterface {
  name = 'ReviewsReturnsSupport1767052800000';
  async up(q: QueryRunner) {
    await q.query(`
-- Visible reviews only. Kept here, so sorting thousands of products stays fast (QLT-01).
ALTER TABLE products ADD review_count int NOT NULL DEFAULT 0 CHECK (review_count >= 0), ADD review_stars int NOT NULL DEFAULT 0 CHECK (review_stars >= 0);
ALTER TABLE stores ADD review_count int NOT NULL DEFAULT 0 CHECK (review_count >= 0), ADD review_stars int NOT NULL DEFAULT 0 CHECK (review_stars >= 0);
CREATE TABLE product_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), suborder_id uuid NOT NULL REFERENCES suborders, product_id uuid NOT NULL REFERENCES products, store_id uuid NOT NULL REFERENCES stores, user_id uuid NOT NULL REFERENCES users,
  rating int NOT NULL CHECK (rating BETWEEN 1 AND 5), text text, reply text, replied_at timestamptz, hidden_at timestamptz, hidden_by uuid REFERENCES users, hidden_reason text, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (suborder_id, product_id), CHECK (hidden_at IS NULL OR hidden_reason IS NOT NULL));
CREATE INDEX ON product_reviews (product_id, created_at DESC) WHERE hidden_at IS NULL;
CREATE INDEX ON product_reviews (store_id, created_at DESC);
CREATE INDEX ON product_reviews (user_id);
CREATE TABLE review_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), product_review_id uuid REFERENCES product_reviews, business_review_id uuid REFERENCES business_reviews, user_id uuid NOT NULL REFERENCES users, reason text NOT NULL,
  resolved_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), CHECK ((product_review_id IS NULL) <> (business_review_id IS NULL)));
CREATE UNIQUE INDEX one_report_of_a_product_review ON review_reports (product_review_id, user_id) WHERE resolved_at IS NULL;
CREATE UNIQUE INDEX one_report_of_a_business_review ON review_reports (business_review_id, user_id) WHERE resolved_at IS NULL;

ALTER TABLE suborders ADD open_returns int NOT NULL DEFAULT 0 CHECK (open_returns >= 0), ADD prepare_days int CHECK (prepare_days >= 0);
CREATE SEQUENCE return_number START WITH 1001;
CREATE TABLE return_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number text NOT NULL UNIQUE DEFAULT 'RET-' || nextval('return_number'), suborder_id uuid NOT NULL REFERENCES suborders, order_item_id uuid NOT NULL REFERENCES order_items,
  user_id uuid NOT NULL REFERENCES users, store_id uuid NOT NULL REFERENCES stores, quantity int NOT NULL CHECK (quantity >= 1), reason text NOT NULL CHECK (reason IN ('damaged','wrong','missing','quality')), description text NOT NULL,
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','refused','item_received','refunded','closed')), outcome text CHECK (outcome IN ('refund','replace','refused','withdrawn')),
  send_back boolean NOT NULL DEFAULT false, needs_agreement boolean NOT NULL DEFAULT false, fault text CHECK (fault IN ('seller','courier','customer')),
  amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (amount >= 0), delivery_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (delivery_amount >= 0), with_delivery boolean NOT NULL DEFAULT false, seller_products numeric(12,2) NOT NULL DEFAULT 0 CHECK (seller_products >= 0),
  refund_id uuid UNIQUE REFERENCES refunds, answer_by timestamptz NOT NULL, answered_at timestamptz, support_since timestamptz, replacement_sent_at timestamptz, closed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status NOT IN ('refunded','closed') OR (closed_at IS NOT NULL AND outcome IS NOT NULL)));
CREATE INDEX ON return_requests (suborder_id);
CREATE INDEX ON return_requests (user_id, created_at DESC);
CREATE INDEX ON return_requests (store_id, created_at DESC);
CREATE INDEX ON return_requests (created_at) WHERE closed_at IS NULL;
CREATE UNIQUE INDEX one_open_return ON return_requests (order_item_id) WHERE closed_at IS NULL;
CREATE TABLE return_files (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), return_id uuid NOT NULL REFERENCES return_requests, by_seller boolean NOT NULL, file_key text NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX ON return_files (return_id);
CREATE TABLE return_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), return_id uuid NOT NULL REFERENCES return_requests, user_id uuid REFERENCES users, by_whom text NOT NULL CHECK (by_whom IN ('customer','seller','staff','system')), step text NOT NULL, text text, created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX ON return_events (return_id, created_at);
CREATE TABLE courier_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), return_id uuid NOT NULL UNIQUE REFERENCES return_requests, courier_id uuid REFERENCES couriers, claimed_amount numeric(12,2) NOT NULL, received_amount numeric(12,2) CHECK (received_amount >= 0),
  reference text, status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','received','given_up')), note text, handled_by uuid REFERENCES users, created_at timestamptz NOT NULL DEFAULT now(), closed_at timestamptz,
  CHECK (status <> 'received' OR (received_amount IS NOT NULL AND reference IS NOT NULL)));

CREATE SEQUENCE ticket_number START WITH 1001;
CREATE TABLE support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number text NOT NULL UNIQUE DEFAULT 'TIC-' || nextval('ticket_number'), user_id uuid NOT NULL REFERENCES users, suborder_id uuid REFERENCES suborders, as_seller boolean NOT NULL DEFAULT false,
  type text NOT NULL CHECK (type IN ('payment','delivery','return','product','account','other')), subject text NOT NULL, priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','escalated','resolved')), assigned_to uuid REFERENCES users, last_message_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'resolved') = (resolved_at IS NOT NULL)));
CREATE INDEX ON support_tickets (user_id, last_message_at DESC);
CREATE INDEX ON support_tickets (created_at) WHERE status <> 'resolved';
CREATE TABLE ticket_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ticket_id uuid NOT NULL REFERENCES support_tickets, user_id uuid NOT NULL REFERENCES users, by_staff boolean NOT NULL, text text NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX ON ticket_messages (ticket_id, created_at);
CREATE TABLE ticket_files (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), message_id uuid NOT NULL REFERENCES ticket_messages, file_key text NOT NULL, name text NOT NULL);
CREATE INDEX ON ticket_files (message_id);

-- Money of a parcel is not released while one of these rows exists (SUP-03).
CREATE TABLE ledger_disputes (ticket_id uuid PRIMARY KEY REFERENCES support_tickets, suborder_id uuid NOT NULL REFERENCES suborders);
CREATE INDEX ON ledger_disputes (suborder_id);
ALTER TABLE ledger_entries ADD return_id uuid REFERENCES return_requests, DROP CONSTRAINT ledger_entries_type_check,
  ADD CONSTRAINT ledger_entries_type_check CHECK (type IN ('sale','delivery','commission','fee','payout','payout_returned','correction','refund','refund_delivery','refund_commission')),
  ADD CONSTRAINT ledger_entries_return_check CHECK ((type LIKE 'refund%') = (return_id IS NOT NULL));
CREATE UNIQUE INDEX one_line_for_a_return ON ledger_entries (return_id, type);

CREATE TABLE custom_settings (product_id uuid PRIMARY KEY REFERENCES products, is_enabled boolean NOT NULL, min_qty int NOT NULL CHECK (min_qty >= 1), options text[] NOT NULL DEFAULT '{}', usual_days int NOT NULL CHECK (usual_days BETWEEN 0 AND 365));
CREATE SEQUENCE custom_number START WITH 1001;
CREATE TABLE custom_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number text NOT NULL UNIQUE DEFAULT 'CO-' || nextval('custom_number'), product_id uuid NOT NULL REFERENCES products, store_id uuid NOT NULL REFERENCES stores, user_id uuid NOT NULL REFERENCES users,
  quantity int NOT NULL CHECK (quantity >= 1), options text[] NOT NULL DEFAULT '{}', requirements text NOT NULL, needed_by date NOT NULL,
  district_id int NOT NULL REFERENCES districts, receiver_name text NOT NULL, receiver_phone text NOT NULL, address_line text NOT NULL, town text NOT NULL,
  status text NOT NULL DEFAULT 'waiting_seller' CHECK (status IN ('waiting_seller','question','awaiting_customer','waiting_payment','rejected','offer_rejected','cancelled')), order_id uuid UNIQUE REFERENCES orders, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON custom_requests (user_id, created_at DESC);
CREATE INDEX ON custom_requests (store_id, created_at DESC);
CREATE TABLE custom_request_files (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL REFERENCES custom_requests, file_key text NOT NULL, name text NOT NULL);
CREATE INDEX ON custom_request_files (request_id);
CREATE TABLE custom_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL REFERENCES custom_requests, name text NOT NULL, quantity int NOT NULL CHECK (quantity >= 1), unit_price numeric(12,2) NOT NULL CHECK (unit_price > 0), customization text NOT NULL, preparation_days int NOT NULL CHECK (preparation_days BETWEEN 0 AND 365),
  delivery_method text NOT NULL CHECK (delivery_method IN ('own','courier','pickup')), courier_id uuid REFERENCES couriers, pickup_location_id uuid REFERENCES pickup_locations, delivery_charge numeric(12,2) NOT NULL CHECK (delivery_charge >= 0), delivery_time text, note text, valid_until date NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','replaced','rejected','accepted')), created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((delivery_method = 'courier') = (courier_id IS NOT NULL)), CHECK ((delivery_method = 'pickup') = (pickup_location_id IS NOT NULL)));
CREATE UNIQUE INDEX one_live_offer ON custom_offers (request_id) WHERE status IN ('open','accepted');
CREATE TABLE custom_request_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL REFERENCES custom_requests, user_id uuid NOT NULL REFERENCES users, step text NOT NULL, text text, created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX ON custom_request_events (request_id, created_at);

CREATE TABLE banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title jsonb NOT NULL, image_key text NOT NULL, link text, position int NOT NULL DEFAULT 0, starts_at timestamptz NOT NULL DEFAULT now(), ends_at timestamptz, is_active boolean NOT NULL DEFAULT true, CHECK (ends_at > starts_at));
CREATE TABLE featured_products (product_id uuid PRIMARY KEY REFERENCES products, position int NOT NULL);
CREATE TABLE policy_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text NOT NULL, version int NOT NULL, title jsonb NOT NULL, content jsonb NOT NULL, published_by uuid NOT NULL REFERENCES users, published_at timestamptz NOT NULL DEFAULT now(), UNIQUE (slug, version));
CREATE SEQUENCE town_number START WITH 100001;
CREATE INDEX ON suborders (placed_at) WHERE placed_at IS NOT NULL;
`);
  }
  async down(q: QueryRunner) {
    await q.query(`DROP INDEX suborders_placed_at_idx1; DROP SEQUENCE town_number;
      DROP TABLE policy_pages, featured_products, banners, custom_request_events, custom_offers, custom_request_files, custom_requests, custom_settings;
      DROP INDEX one_line_for_a_return;
      ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_return_check, DROP CONSTRAINT ledger_entries_type_check, DROP return_id, ADD CONSTRAINT ledger_entries_type_check CHECK (type IN ('sale','delivery','commission','fee','payout','payout_returned','correction'));
      DROP TABLE ledger_disputes, ticket_files, ticket_messages, support_tickets, courier_claims, return_events, return_files, return_requests, review_reports, product_reviews;
      ALTER TABLE suborders DROP open_returns, DROP prepare_days; ALTER TABLE products DROP review_count, DROP review_stars; ALTER TABLE stores DROP review_count, DROP review_stars;
      DROP SEQUENCE return_number, ticket_number, custom_number;`);
  }
}
