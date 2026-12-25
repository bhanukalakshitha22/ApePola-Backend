import { UnprocessableEntityException } from '@nestjs/common';
import { AvailabilityType as T } from '../enums/products.enums.js';
import type { Rule } from '../services/availability.js';
import { cents } from '../services/prices.js';

export type VariantInput = { id?: string; name?: string | null; price?: string | number | null; stock?: number; lowStockLevel?: number };
export type Details = {
  unit: string; price: string | number; discountPrice: string | number | null; minQty: number; maxQty: number; optionName: string | null;
  tiersEnabled: boolean; tiers: { minQty: number; unitPrice: string | number }[]; variants: VariantInput[]; availability: Rule; ingredients: string | null; shelfLife: string | null;
};
const stop = (code: string, message: string) => { throw new UnprocessableEntityException({ code, message }); };

/** Checks the whole product, also when only one field changes. */
export function checkDetails(d: Details) {
  if (d.discountPrice != null && cents(d.discountPrice) >= cents(d.price)) stop('DISCOUNT_TOO_HIGH', 'The discount price must be lower than the price.');
  if (d.maxQty < d.minQty) stop('QUANTITY_LIMITS', 'The maximum quantity must not be lower than the minimum.');
  checkOptions(d);
  checkTiers(d);
  checkAvailability(d.availability);
}
function checkOptions(d: Details) {
  const names = d.variants.map((v) => v.name?.toLowerCase());
  if (d.variants.length === 1 && !names[0]) return;
  if (names.some((n) => !n)) stop('OPTION_NAME_MISSING', 'Give every option a name.');
  if (new Set(names).size !== names.length) stop('OPTION_NAME_TWICE', 'Two options have the same name.');
  if (!d.optionName) stop('OPTION_KIND_MISSING', 'Say what the options are, for example "Size".');
}
/** PRD-10. When the quantity prices are off, they stay saved and only their own order is checked. */
function checkTiers(d: Details) {
  const tiers = d.tiers;
  if (tiers.some((t, i) => i > 0 && (t.minQty <= tiers[i - 1].minQty || cents(t.unitPrice) >= cents(tiers[i - 1].unitPrice)))) stop('TIER_ORDER', 'In quantity prices, each quantity must be higher and each price lower than the one before.');
  if (!d.tiersEnabled) return;
  if (!tiers.length) stop('TIERS_MISSING', 'Add at least one quantity price first.');
  if (tiers[0].minQty <= d.minQty) stop('TIER_QUANTITY', 'The first quantity price must start above the minimum quantity.');
  if (tiers.at(-1)!.minQty > d.maxQty) stop('TIER_QUANTITY', 'A quantity price cannot start above the maximum quantity.');
  if (cents(tiers[0].unitPrice) >= cents(d.discountPrice ?? d.price)) stop('TIER_PRICE', 'Quantity prices must be lower than the price customers pay for one.');
  if (d.variants.some((v) => v.price != null)) stop('TIERS_WITH_OPTION_PRICES', 'Quantity prices cannot be used when an option has its own price.');
}
function checkAvailability(a: Rule) {
  if (a.type === T.Weekly && !a.harvestWeekdays?.length) stop('HARVEST_DAYS_MISSING', 'Choose at least one harvest day.');
  if ([T.MadeToOrder, T.PreOrder].includes(a.type) && !(a.days && a.days >= 1)) stop('DAYS_MISSING', 'Enter the number of days, from 1 to 180.');
  if (a.type === T.Notice && !a.noticeHours) stop('NOTICE_MISSING', 'Enter the hours of notice, from 1 to 720.');
  if (a.type === T.Season && !(a.seasonFromMonth && a.seasonToMonth)) stop('SEASON_MISSING', 'Choose the first and last month of the season.');
}
/** Keeps only the fields that belong to the type. */
export function cleanAvailability(a: Partial<Rule> & { type: T }): Rule {
  const only = <V>(types: T[], v: V | null | undefined) => (types.includes(a.type) ? (v ?? null) : null);
  return {
    type: a.type, days: only([T.InStock, T.MadeToOrder, T.PreOrder], a.days ?? 0), noticeHours: only([T.Notice], a.noticeHours),
    harvestWeekdays: only([T.Weekly], a.harvestWeekdays && [...a.harvestWeekdays].sort((x, y) => x - y)), seasonFromMonth: only([T.Season], a.seasonFromMonth), seasonToMonth: only([T.Season], a.seasonToMonth),
  };
}
/** PRD-08 */
export function checkFood(needed: boolean, d: { ingredients: string | null; shelfLife: string | null }) {
  if (needed && !(d.ingredients && d.shelfLife)) stop('FOOD_DETAILS_MISSING', 'Food products need the ingredients and the shelf life.');
}
export function checkPhotos(count: number) {
  if (count < 1) stop('PHOTO_MISSING', 'Add at least one photo.');
}
