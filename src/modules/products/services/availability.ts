import { AvailabilityType as T } from '../enums/products.enums.js';

export type Rule = { type: T; days: number | null; noticeHours: number | null; harvestWeekdays: number[] | null; seasonFromMonth: number | null; seasonToMonth: number | null };

const HOUR = 3_600_000;
/** The calendar day in Sri Lanka, such as "2026-12-28", whatever the server's time zone is (QLT-08). */
export const colomboDay = (d: Date) => new Date(d.getTime() + 5.5 * HOUR).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 24 * HOUR).toISOString().slice(0, 10);

/** Types where the stock is a real limit. For "weekly" it is the quantity of one harvest. */
export const LIMITED: T[] = [T.InStock, T.Weekly, T.Season];
export const isLimited = (type: T) => LIMITED.includes(type);

/** Can it be ordered now, and what is the first day it can leave the seller (PRD-14, PRD-15)? */
export function availabilityNow(r: Rule, stock: number, now = new Date()) {
  const today = colomboDay(now);
  const month = Number(today.slice(5, 7));
  const [from, to] = [r.seasonFromMonth ?? 1, r.seasonToMonth ?? 12];
  const soldOut = isLimited(r.type) && stock <= 0;
  // A season may cross the new year, for example December to January.
  const offSeason = r.type === T.Season && !(from <= to ? month >= from && month <= to : month >= from || month <= to);
  let ready = addDays(today, r.type === T.Season ? 0 : (r.days ?? 0));
  if (r.type === T.Weekly) {
    // The order must arrive before the harvest day, so today's harvest never counts.
    ready = addDays(today, 1);
    while (!r.harvestWeekdays!.includes(new Date(ready).getUTCDay())) ready = addDays(ready, 1);
  }
  if (r.type === T.Notice) ready = colomboDay(new Date(now.getTime() + r.noticeHours! * HOUR));
  const canOrder = !soldOut && !offSeason;
  return { canOrder, soldOut, offSeason, returnsInMonth: offSeason ? from : null, readyDate: canOrder ? ready : null };
}
