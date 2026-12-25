import { AvailabilityType as T } from '../src/modules/products/enums/products.enums.js';
import { availabilityNow, type Rule } from '../src/modules/products/services/availability.js';
import { priceLevels, unitPrice } from '../src/modules/products/services/prices.js';
import { checkDetails, cleanAvailability, type Details } from '../src/modules/products/validators/product-rules.js';

const rule = (r: Partial<Rule> & { type: T }) => cleanAvailability(r);
const at = (s: string) => new Date(s);
const code = (f: () => void) => { try { f(); return null; } catch (e) { return (e as any).getResponse().code; } };

describe('Quantity prices (PRD-10 to PRD-13)', () => {
  const p = { price: '1000.00', discountPrice: null, minQty: 1, tiersEnabled: true, tiers: [{ minQty: 10, unitPrice: '900.00' }, { minQty: 50, unitPrice: '800.00' }, { minQty: 100, unitPrice: '700.00' }] };
  it('uses the level reached for every unit', () => {
    expect([1, 9, 10, 49, 50, 99, 100, 500].map((n) => unitPrice(p, n))).toEqual(['1000.00', '1000.00', '900.00', '900.00', '800.00', '800.00', '700.00', '700.00']);
    expect(unitPrice({ ...p, tiersEnabled: false }, 100)).toBe('1000.00');
    expect(unitPrice({ ...p, tiersEnabled: false, discountPrice: '950.50' }, 1)).toBe('950.50');
    expect(unitPrice({ ...p, tiersEnabled: false, discountPrice: '950.50' }, 1, '1200.00')).toBe('1200.00');
  });
  it('shows only levels a customer can reach', () => {
    expect(priceLevels(p, 60)).toEqual([{ minQty: 1, unitPrice: '1000.00', percentOff: 0 }, { minQty: 10, unitPrice: '900.00', percentOff: 10 }, { minQty: 50, unitPrice: '800.00', percentOff: 20 }]);
    expect(priceLevels(p, 5)).toEqual([]);
  });
});

describe('First ready date (PRD-14, PRD-15)', () => {
  // 2026-12-25 is a Friday. 20:00 UTC is already Saturday in Sri Lanka.
  it('uses the day in Sri Lanka', () => {
    expect(availabilityNow(rule({ type: T.InStock, days: 2 }), 5, at('2026-12-25T06:00:00Z')).readyDate).toBe('2026-12-27');
    expect(availabilityNow(rule({ type: T.InStock }), 5, at('2026-12-25T20:00:00Z')).readyDate).toBe('2026-12-26');
  });
  it('takes the next harvest day, never today', () => {
    const friday = at('2026-12-25T06:00:00Z');
    expect(availabilityNow(rule({ type: T.Weekly, harvestWeekdays: [5] }), 5, friday).readyDate).toBe('2027-01-01');
    expect(availabilityNow(rule({ type: T.Weekly, harvestWeekdays: [1, 6] }), 5, friday).readyDate).toBe('2026-12-26');
  });
  it('counts days, hours, and seasons over the new year', () => {
    const now = at('2026-12-25T06:00:00Z');
    expect(availabilityNow(rule({ type: T.MadeToOrder, days: 5 }), 0, now)).toMatchObject({ canOrder: true, readyDate: '2026-12-30' });
    expect(availabilityNow(rule({ type: T.Notice, noticeHours: 48 }), 0, now).readyDate).toBe('2026-12-27');
    expect(availabilityNow(rule({ type: T.Season, seasonFromMonth: 12, seasonToMonth: 1 }), 5, now)).toMatchObject({ canOrder: true, readyDate: '2026-12-25' });
    expect(availabilityNow(rule({ type: T.Season, seasonFromMonth: 5, seasonToMonth: 8 }), 5, now)).toMatchObject({ canOrder: false, offSeason: true, returnsInMonth: 5, readyDate: null });
    expect(availabilityNow(rule({ type: T.InStock }), 0, now)).toMatchObject({ canOrder: false, soldOut: true });
  });
});

describe('Product rules', () => {
  const d = (x: Partial<Details> = {}): Details => ({ unit: 'piece', price: 1000, discountPrice: null, minQty: 1, maxQty: 100, optionName: null, tiersEnabled: true, tiers: [{ minQty: 10, unitPrice: 900 }, { minQty: 50, unitPrice: 800 }], variants: [{}], availability: rule({ type: T.InStock }), ingredients: null, shelfLife: null, ...x });
  it.each([
    [{}, null],
    [{ discountPrice: 1000 }, 'DISCOUNT_TOO_HIGH'],
    [{ minQty: 101 }, 'QUANTITY_LIMITS'],
    [{ tiers: [{ minQty: 10, unitPrice: 900 }, { minQty: 10, unitPrice: 800 }] }, 'TIER_ORDER'],
    [{ tiers: [{ minQty: 10, unitPrice: 900 }, { minQty: 20, unitPrice: 900 }] }, 'TIER_ORDER'],
    [{ maxQty: 49 }, 'TIER_QUANTITY'],
    [{ minQty: 10 }, 'TIER_QUANTITY'],
    [{ discountPrice: 900 }, 'TIER_PRICE'],
    [{ discountPrice: 900, tiersEnabled: false }, null],
    [{ tiers: [] }, 'TIERS_MISSING'],
    [{ optionName: 'Size', variants: [{ name: 'S' }, { name: 'L', price: 1200 }] }, 'TIERS_WITH_OPTION_PRICES'],
    [{ optionName: 'Size', variants: [{ name: 'S' }, { name: 's' }] }, 'OPTION_NAME_TWICE'],
    [{ optionName: 'Size', variants: [{ name: 'S' }, {}] }, 'OPTION_NAME_MISSING'],
    [{ variants: [{ name: 'S' }] }, 'OPTION_KIND_MISSING'],
    [{ availability: rule({ type: T.Weekly, harvestWeekdays: [] }) }, 'HARVEST_DAYS_MISSING'],
    [{ availability: rule({ type: T.PreOrder }) }, 'DAYS_MISSING'],
    [{ availability: rule({ type: T.Notice }) }, 'NOTICE_MISSING'],
    [{ availability: rule({ type: T.Season, seasonFromMonth: 5 }) }, 'SEASON_MISSING'],
  ] as [Partial<Details>, string | null][])('%j gives %s', (x, expected) => expect(code(() => checkDetails(d(x)))).toBe(expected));
});
