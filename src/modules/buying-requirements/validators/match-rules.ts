import { PER_MONTH, type Frequency } from '../enums/requirements.enums.js';

const IGNORE = new Set(['fresh', 'organic', 'quality', 'grade', 'large', 'small', 'local']);
const singular = (w: string) => w.replace(/ies$/, 'y').replace(/(o|x|ch|sh|ss)es$/, '$1').replace(/([^s])s$/, '$1');
const words = (text: string) => text.toLowerCase().normalize('NFC').split(/[^\p{L}\p{M}]+/u).filter((w) => w.length > 2 && !IGNORE.has(w)).map(singular);

/** "Fresh tomatoes for salad" is about "tomato": the last word before a comma, a bracket, "for" or "with". */
export function sameProduct(wanted: string, name: string) {
  const main = words(wanted.split(/[,(]|\s(?:for|with)\s/i)[0]).at(-1);
  return !!main && words(name).includes(main);
}

export type Wanted = { item: string; categoryId: string; districtId: number; quantity: string | number; unit: string; frequency: Frequency };
export type Supplier = { categoryIds: string[]; districtId: number; reach: Set<number>; products: { name: string; categoryId: string }[]; offers: { names: string[]; unit: string; capacity: number | null }[] };
export type Match = { good: boolean; sells: string | null; capacity: number | null; enough: boolean; near: boolean };

/** Null: wrong category or place. Good: it also sells the product and can make enough (B2B-19, B2B-21). */
export function match(r: Wanted, s: Supplier): Match | null {
  const near = s.districtId === r.districtId;
  if (!s.categoryIds.includes(r.categoryId) || !(near || s.reach.has(r.districtId))) return null;
  const offers = s.offers.flatMap((o) => { const name = o.names.find((n) => sameProduct(r.item, n)); return name ? [{ ...o, name }] : []; });
  const product = s.products.find((p) => p.categoryId === r.categoryId && sameProduct(r.item, p.name));
  // Only a capacity in the same unit can be compared. The best offer counts.
  const known = offers.filter((o) => o.capacity !== null && o.unit.trim().toLowerCase() === r.unit).map((o) => o.capacity!);
  const capacity = known.length && known.length === offers.length ? Math.max(...known) : null;
  const enough = capacity === null || capacity >= Number(r.quantity) * PER_MONTH[r.frequency];
  const sells = offers[0]?.name ?? product?.name ?? null;
  return { good: sells !== null && enough, sells, capacity, enough, near };
}
