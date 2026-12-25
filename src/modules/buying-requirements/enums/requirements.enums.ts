export enum Frequency { Once = 'once', Daily = 'daily', Weekly = 'weekly', Monthly = 'monthly' }
/** Deliveries in a month. */
export const PER_MONTH: Record<Frequency, number> = { once: 1, daily: 30, weekly: 4, monthly: 1 };
