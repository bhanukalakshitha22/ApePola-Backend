import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Part 1: accounts, places, categories, businesses, shops, plans, notifications and the audit log. */
export class AccountsAndSellers1766620800000 implements MigrationInterface {
  name = 'AccountsAndSellers1766620800000';
  async up(q: QueryRunner) {
    await q.query(`
CREATE TABLE provinces (id int PRIMARY KEY, name_en text NOT NULL UNIQUE, name_si text NOT NULL, name_ta text NOT NULL);
CREATE TABLE districts (
  id int PRIMARY KEY, province_id int NOT NULL REFERENCES provinces, slug text NOT NULL UNIQUE,
  name_en text NOT NULL, name_si text NOT NULL, name_ta text NOT NULL);
CREATE TABLE towns (
  id int PRIMARY KEY, district_id int NOT NULL REFERENCES districts,
  name_en text NOT NULL, name_si text NOT NULL, name_ta text NOT NULL, UNIQUE (district_id, name_en));
CREATE TABLE categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), parent_id uuid REFERENCES categories, slug text NOT NULL UNIQUE,
  name_en text NOT NULL, name_si text NOT NULL, name_ta text NOT NULL, is_restricted boolean NOT NULL DEFAULT false, position int NOT NULL DEFAULT 0);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, email text UNIQUE, phone text UNIQUE, password_hash text NOT NULL,
  language text NOT NULL DEFAULT 'en' CHECK (language IN ('en','si','ta')),
  verified_at timestamptz, suspended_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (email IS NOT NULL OR phone IS NOT NULL), CHECK (email = lower(email)), CHECK (phone ~ '^947[0-9]{8}$'));
CREATE TABLE user_roles (
  user_id uuid NOT NULL REFERENCES users, role text NOT NULL CHECK (role IN ('admin','finance','support')), PRIMARY KEY (user_id, role));
CREATE TABLE verification_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  purpose text NOT NULL, target text NOT NULL, code_hash text NOT NULL, attempts int NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL, used_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON verification_codes (user_id, purpose, created_at DESC);
CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE, previous_hash text, rotated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON sessions (user_id);
CREATE INDEX ON sessions (previous_hash);
CREATE TABLE addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, district_id int NOT NULL REFERENCES districts,
  label text NOT NULL, receiver_name text NOT NULL, phone text NOT NULL, line text NOT NULL, town text NOT NULL,
  is_default boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON addresses (user_id);
CREATE UNIQUE INDEX one_default_address ON addresses (user_id) WHERE is_default;

CREATE TABLE businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_user_id uuid NOT NULL UNIQUE REFERENCES users, district_id int NOT NULL REFERENCES districts,
  kind text NOT NULL CHECK (kind IN ('individual','registered')), name text NOT NULL, owner_name text NOT NULL, nic_number text NOT NULL, br_number text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','under_review','more_info','approved','rejected')),
  status_reason text, terms_version text, terms_accepted_at timestamptz, submitted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (kind = 'individual' OR br_number IS NOT NULL),
  CHECK (status = 'draft' OR terms_accepted_at IS NOT NULL),
  CHECK (status NOT IN ('rejected','more_info') OR status_reason IS NOT NULL));
CREATE INDEX ON businesses (status, submitted_at);
CREATE TABLE business_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses, type text NOT NULL CHECK (type IN ('nic','br','bank_proof')),
  file_key text NOT NULL, status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')), reason text,
  reviewed_by uuid REFERENCES users, reviewed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, type), CHECK (status <> 'rejected' OR reason IS NOT NULL));
CREATE TABLE bank_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses,
  bank text NOT NULL, branch text NOT NULL, account_name text NOT NULL, account_number text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','replaced')), reason text,
  approved_by uuid REFERENCES users, approved_at timestamptz, is_active boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT is_active OR (status = 'approved' AND approved_at IS NOT NULL)));
CREATE UNIQUE INDEX one_active_bank_account ON bank_accounts (business_id) WHERE is_active;
CREATE UNIQUE INDEX one_pending_bank_account ON bank_accounts (business_id) WHERE status = 'pending';
CREATE TABLE business_categories (
  business_id uuid NOT NULL REFERENCES businesses, category_id uuid NOT NULL REFERENCES categories, PRIMARY KEY (business_id, category_id));

CREATE TABLE stores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL UNIQUE REFERENCES businesses, district_id int NOT NULL REFERENCES districts,
  slug text UNIQUE, qr_code text UNIQUE, name text NOT NULL, description jsonb NOT NULL DEFAULT '{}', logo_key text, cover_key text, opening_hours jsonb,
  is_active boolean NOT NULL DEFAULT false, badge text NOT NULL DEFAULT 'none' CHECK (badge IN ('none','identity','business')),
  is_closed boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT is_active OR (slug IS NOT NULL AND qr_code IS NOT NULL AND badge <> 'none')));
CREATE INDEX ON stores (district_id) WHERE is_active;
CREATE FUNCTION keep_store_links() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN
  IF OLD.slug IS NOT NULL AND (NEW.slug IS DISTINCT FROM OLD.slug OR NEW.qr_code IS DISTINCT FROM OLD.qr_code) THEN
    RAISE EXCEPTION 'A shop link and QR code never change (STO-02, SEL-14)'; END IF; RETURN NEW; END $f$;
CREATE TRIGGER keep_store_links BEFORE UPDATE ON stores FOR EACH ROW EXECUTE FUNCTION keep_store_links();
CREATE TABLE pickup_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), store_id uuid NOT NULL REFERENCES stores, district_id int NOT NULL REFERENCES districts,
  name text NOT NULL, address text NOT NULL, opening_hours jsonb, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON pickup_locations (store_id);

CREATE TABLE subscription_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, monthly_price numeric(12,2) NOT NULL CHECK (monthly_price >= 0),
  product_limit int NOT NULL, has_b2b boolean NOT NULL);
CREATE TABLE subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses, plan_id uuid NOT NULL REFERENCES subscription_plans,
  price_paid numeric(12,2) NOT NULL, starts_at timestamptz NOT NULL DEFAULT now(), ends_at timestamptz, CHECK (ends_at > starts_at));
CREATE UNIQUE INDEX one_open_subscription ON subscriptions (business_id) WHERE ends_at IS NULL;

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users, channel text NOT NULL CHECK (channel IN ('app','email','sms')),
  event text NOT NULL, data jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz, failed_at timestamptz, read_at timestamptz);
CREATE INDEX ON notifications (user_id, created_at DESC) WHERE channel = 'app';
CREATE INDEX waiting_notifications ON notifications (created_at) WHERE sent_at IS NULL AND failed_at IS NULL;

CREATE TABLE audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid REFERENCES users, action text NOT NULL,
  entity_type text NOT NULL, entity_id text NOT NULL, reason text, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON audit_log (created_at DESC);
CREATE INDEX ON audit_log (entity_type, entity_id);
CREATE FUNCTION audit_log_is_final() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN
  RAISE EXCEPTION 'The audit log cannot be changed (ADM-03)'; END $f$;
CREATE TRIGGER audit_log_is_final BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_log_is_final();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION audit_log_is_final();
`);
  }
  async down(q: QueryRunner) {
    await q.query(`DROP TABLE audit_log, notifications, subscriptions, subscription_plans, pickup_locations, stores, business_categories, bank_accounts,
      business_documents, businesses, addresses, sessions, verification_codes, user_roles, users, categories, towns, districts, provinces;
      DROP FUNCTION audit_log_is_final, keep_store_links;`);
  }
}
