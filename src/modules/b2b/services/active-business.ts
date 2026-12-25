/**
 * The only place that says which businesses may use wholesale: approved, not suspended, the shop (if there is one) is open to the public,
 * and a plan with wholesale is paid (B2B-01). Use it in searches where "b" is the table "businesses".
 */
export const ACTIVE = `b.status = 'approved'
  AND EXISTS (SELECT 1 FROM users au WHERE au.id = b.owner_user_id AND au.suspended_at IS NULL)
  AND NOT EXISTS (SELECT 1 FROM stores ast WHERE ast.business_id = b.id AND NOT ast.is_active)
  AND EXISTS (SELECT 1 FROM subscriptions asu JOIN subscription_plans ap ON ap.id = asu.plan_id AND ap.has_b2b WHERE asu.business_id = b.id AND asu.starts_at <= now() + interval '5 seconds' AND (asu.ends_at IS NULL OR asu.ends_at > now()))`;
/** An offer that others can see (B2B-17). "o" is the table "wholesale_offers". */
export const VISIBLE_OFFER = `o.removed_at IS NULL AND NOT o.is_hidden AND (o.product_id IS NULL OR EXISTS (SELECT 1 FROM products op WHERE op.id = o.product_id AND op.status = 'live' AND op.removed_at IS NULL))`;
/** Neither side blocked the other (B2B-09). */
export const NOT_BLOCKED = (a: string, b: string) => `NOT EXISTS (SELECT 1 FROM business_blocks bl WHERE (bl.blocker_id = ${a} AND bl.blocked_id = ${b}) OR (bl.blocker_id = ${b} AND bl.blocked_id = ${a}))`;
