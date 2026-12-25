import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Part 4: payments, bank slips, refunds, seller balances and payouts, and paying for the Business plan. */
export class Payments1766880000000 implements MigrationInterface {
  name = 'Payments1766880000000';
  async up(q: QueryRunner) {
    await q.query(`
CREATE SEQUENCE payment_number START WITH 10001;
CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reference text NOT NULL UNIQUE DEFAULT 'PAY-' || nextval('payment_number'),
  order_id uuid REFERENCES orders, business_id uuid REFERENCES businesses, user_id uuid NOT NULL REFERENCES users,
  method text NOT NULL CHECK (method IN ('card','lankaqr','bank')), status text NOT NULL CHECK (status IN ('waiting','checking','paid','failed','mismatch','charged_back')),
  amount numeric(12,2) NOT NULL CHECK (amount > 0), is_extra boolean NOT NULL DEFAULT false,
  gateway_ref text UNIQUE, gateway_method text, gateway_fee numeric(12,2) CHECK (gateway_fee BETWEEN 0 AND amount),
  paid_at timestamptz, checked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((order_id IS NULL) <> (business_id IS NULL)), CHECK (status <> 'paid' OR paid_at IS NOT NULL));
CREATE INDEX ON payments (order_id);
CREATE INDEX ON payments (business_id);
CREATE UNIQUE INDEX one_payment_for_an_order ON payments (order_id) WHERE status IN ('paid','charged_back') AND NOT is_extra;
CREATE INDEX ON payments (created_at) WHERE method <> 'bank' AND (status IN ('waiting','failed') OR gateway_fee IS NULL);
CREATE TABLE payment_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payment_id uuid NOT NULL REFERENCES payments, event_key text NOT NULL UNIQUE, payload jsonb NOT NULL, received_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE bank_slips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payment_id uuid NOT NULL REFERENCES payments, file_key text NOT NULL, bank_reference text UNIQUE,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','approved','rejected')), reason text, reviewed_by uuid REFERENCES users, reviewed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'approved' OR bank_reference IS NOT NULL));
CREATE INDEX ON bank_slips (status, created_at);

CREATE SEQUENCE refund_number START WITH 10001;
CREATE TABLE refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number text NOT NULL UNIQUE DEFAULT 'REF-' || nextval('refund_number'),
  payment_id uuid NOT NULL REFERENCES payments, suborder_id uuid REFERENCES suborders, user_id uuid NOT NULL REFERENCES users,
  amount numeric(12,2) NOT NULL CHECK (amount > 0), reason text NOT NULL, method text NOT NULL CHECK (method IN ('payhere','bank')),
  status text NOT NULL CHECK (status IN ('account_needed','requested','processing','paid','failed')), problem text,
  bank_account jsonb, reference text, handled_by uuid REFERENCES users, created_at timestamptz NOT NULL DEFAULT now(), paid_at timestamptz,
  CHECK (status <> 'paid' OR (paid_at IS NOT NULL AND reference IS NOT NULL)));
CREATE INDEX ON refunds (payment_id);
CREATE INDEX ON refunds (user_id);
CREATE INDEX ON refunds (status, created_at);

CREATE SEQUENCE payout_number START WITH 10001;
CREATE TABLE payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number text NOT NULL UNIQUE DEFAULT 'OUT-' || nextval('payout_number'),
  store_id uuid NOT NULL REFERENCES stores, bank_account_id uuid NOT NULL REFERENCES bank_accounts, amount numeric(12,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','processing','paid','rejected')), reason text, bank_reference text UNIQUE, handled_by uuid REFERENCES users,
  pay_by date NOT NULL, requested_at timestamptz NOT NULL DEFAULT now(), paid_at timestamptz,
  CHECK (status <> 'paid' OR (bank_reference IS NOT NULL AND paid_at IS NOT NULL)), CHECK (status <> 'rejected' OR reason IS NOT NULL));
CREATE INDEX ON payouts (store_id, requested_at DESC);
CREATE INDEX ON payouts (status, requested_at);
CREATE TABLE ledger_holds (
  suborder_id uuid PRIMARY KEY REFERENCES suborders, store_id uuid NOT NULL REFERENCES stores, order_id uuid NOT NULL REFERENCES orders, number text NOT NULL,
  paid_before numeric(12,2) NOT NULL, paid_part numeric(12,2) NOT NULL, paid_total numeric(12,2) NOT NULL,
  hold_until timestamptz NOT NULL, ended_at timestamptz, released_at timestamptz);
CREATE INDEX ON ledger_holds (ended_at) WHERE ended_at IS NOT NULL AND released_at IS NULL;
CREATE TABLE ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), store_id uuid NOT NULL REFERENCES stores, suborder_id uuid REFERENCES ledger_holds, payout_id uuid REFERENCES payouts,
  type text NOT NULL CHECK (type IN ('sale','delivery','commission','fee','payout','payout_returned','correction')), amount numeric(12,2) NOT NULL CHECK (amount <> 0), reference text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(), CHECK ((type IN ('payout','payout_returned')) = (payout_id IS NOT NULL)));
CREATE INDEX ON ledger_entries (store_id, created_at DESC);
CREATE UNIQUE INDEX one_line_of_each_type ON ledger_entries (suborder_id, type) WHERE type IN ('sale','delivery','commission','fee');
CREATE UNIQUE INDEX one_line_for_a_payout ON ledger_entries (payout_id, type);
CREATE FUNCTION ledger_is_final() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'A statement line never changes. Add a correction (SET-04)'; END $$;
CREATE TRIGGER ledger_is_final BEFORE UPDATE OR DELETE ON ledger_entries FOR EACH ROW EXECUTE FUNCTION ledger_is_final();
CREATE TRIGGER ledger_is_final_all BEFORE TRUNCATE ON ledger_entries EXECUTE FUNCTION ledger_is_final();

ALTER TABLE subscriptions ADD payment_id uuid UNIQUE REFERENCES payments, ADD reminded_at timestamptz, ADD closed_at timestamptz;
`);
  }
  async down(q: QueryRunner) {
    await q.query(`ALTER TABLE subscriptions DROP payment_id, DROP reminded_at, DROP closed_at;
      DROP TABLE ledger_entries, ledger_holds, payouts, refunds, bank_slips, payment_messages, payments;
      DROP FUNCTION ledger_is_final; DROP SEQUENCE payment_number, refund_number, payout_number;`);
  }
}
