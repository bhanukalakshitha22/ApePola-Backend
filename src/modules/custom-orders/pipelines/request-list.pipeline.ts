/** Who must do something now. It follows `shownStatus`, and reads the orders, because the lists are filtered by it. `r` is the request. */
const VALID = `EXISTS (SELECT 1 FROM custom_offers o WHERE o.request_id = r.id AND o.status IN ('open','accepted') AND o.valid_until >= (now() AT TIME ZONE 'Asia/Colombo')::date)`;
const PAID = `EXISTS (SELECT 1 FROM orders o WHERE o.id = r.order_id AND o.paid_at IS NOT NULL)`;
const ORDER_OPEN = `(r.order_id IS NOT NULL AND NOT ${PAID} AND NOT EXISTS (SELECT 1 FROM suborders s WHERE s.order_id = r.order_id AND s.status = 'cancelled'))`;
export const WAITING_FOR = `CASE WHEN r.status = 'waiting_seller' THEN 'seller' WHEN r.status = 'question' OR (r.status = 'awaiting_customer' AND ${VALID}) OR (r.status = 'waiting_payment' AND (${ORDER_OPEN} OR (NOT ${PAID} AND ${VALID}))) THEN 'customer' ELSE 'nobody' END`;
