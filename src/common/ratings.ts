/** The only place that orders by rating: never shown, only used for sorting (REV-09). `t` has review_count and review_stars. */
export const FAIR = (t: string) => `(40.0 + ${t}.review_stars) / (10 + ${t}.review_count) DESC, ${t}.review_count DESC`;
/** What people see. Null without reviews. */
export const rating = (x: { reviewCount: number; reviewStars: number }) => ({ average: x.reviewCount ? Math.round((x.reviewStars / x.reviewCount) * 10) / 10 : null, count: x.reviewCount });
