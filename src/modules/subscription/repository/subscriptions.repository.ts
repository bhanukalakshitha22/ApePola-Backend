import { Injectable } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { SubscriptionPlan } from '../models/subscription.models.js';

@Injectable()
export class SubscriptionsRepository {
  constructor(private readonly tx: TransactionService) {}
  plans() { return this.tx.manager.find(SubscriptionPlan, { order: { monthlyPrice: 'ASC' } }); }
  async startStandard(businessId: string) {
    await this.tx.manager.query(
      `INSERT INTO subscriptions (business_id, plan_id, price_paid) SELECT $1, id, 0 FROM subscription_plans WHERE name = 'standard' ON CONFLICT (business_id) WHERE ends_at IS NULL DO NOTHING`, [businessId]);
  }
  setPrice(name: string, monthlyPrice: string) { return this.tx.manager.update(SubscriptionPlan, { name: name as never }, { monthlyPrice }); }
  /** A month that starts now, or after the months that are already paid. */
  async addMonth(businessId: string, paymentId: string, price: string): Promise<Date> {
    const [row] = await this.tx.manager.query(
      `INSERT INTO subscriptions (business_id, plan_id, price_paid, payment_id, starts_at, ends_at)
       SELECT $1, p.id, $3, $2, s.at, s.at + interval '1 month' FROM subscription_plans p, (SELECT greatest(now(), max(ends_at)) AS at FROM subscriptions WHERE business_id = $1) s WHERE p.name = 'business' RETURNING ends_at`, [businessId, paymentId, price]);
    return row.ends_at;
  }
  toRemind(days: number): Promise<{ id: string; businessId: string; endsAt: Date }[]> {
    return this.tx.manager.query(`SELECT s.id, s.business_id AS "businessId", s.ends_at AS "endsAt" FROM subscriptions s WHERE s.reminded_at IS NULL AND s.ends_at BETWEEN now() AND now() + $1 * interval '1 day'
      AND NOT EXISTS (SELECT 1 FROM subscriptions n WHERE n.business_id = s.business_id AND n.ends_at > s.ends_at) LIMIT 500`, [days]);
  }
  toClose(): Promise<{ id: string; businessId: string; renewed: boolean }[]> {
    return this.tx.manager.query(`SELECT s.id, s.business_id AS "businessId", EXISTS (SELECT 1 FROM subscriptions n WHERE n.business_id = s.business_id AND n.ends_at > now()) AS renewed
      FROM subscriptions s WHERE s.closed_at IS NULL AND s.ends_at <= now() ORDER BY s.ends_at LIMIT 500`);
  }
  /** False when another worker was faster. */
  async mark(id: string, column: 'reminded_at' | 'closed_at') { return (await this.tx.manager.query(`UPDATE subscriptions SET ${column} = now() WHERE id = $1 AND ${column} IS NULL`, [id]))[1] === 1; }
  /** A paid Business month comes before the free Standard plan. `ends_at` counts the months that are paid ahead. The 5 seconds are for a database clock that is corrected backwards. */
  async current(businessId: string): Promise<{ name: string; product_limit: number; ends_at: Date | null } | undefined> {
    const [row] = await this.tx.manager.query(
      `SELECT p.name, p.product_limit, CASE WHEN s.ends_at IS NOT NULL THEN (SELECT max(n.ends_at) FROM subscriptions n WHERE n.business_id = s.business_id AND n.plan_id = s.plan_id) END AS ends_at FROM subscriptions s JOIN subscription_plans p ON p.id = s.plan_id
       WHERE s.business_id = $1 AND s.starts_at <= now() + interval '5 seconds' AND (s.ends_at IS NULL OR s.ends_at > now()) ORDER BY p.monthly_price DESC LIMIT 1`, [businessId]);
    return row;
  }
}
