export const MIN_PAYOUT = 1000;
export const PAYOUT_WORKING_DAYS = 3;

/** The part of the payment fee for one parcel, in cents. All parts together are exactly the fee. */
export const feePart = (fee: number, before: number, part: number, total: number) => (total ? Math.round((fee * (before + part)) / total) - Math.round((fee * before) / total) : 0);

/** Working days after today in Sri Lanka, without weekends. Public holidays are not known here. */
export function payBy(now: Date, days = PAYOUT_WORKING_DAYS) {
  const d = new Date(new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10));
  while (days > 0) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() % 6) days--; }
  return d.toISOString().slice(0, 10);
}
