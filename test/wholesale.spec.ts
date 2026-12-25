import 'reflect-metadata';
import { UnprocessableEntityException } from '@nestjs/common';
import { checkLevels } from '../src/modules/b2b/validators/offer-rules.js';
import { Frequency } from '../src/modules/buying-requirements/enums/requirements.enums.js';
import { match, sameProduct, type Supplier, type Wanted } from '../src/modules/buying-requirements/validators/match-rules.js';

describe('Wholesale price levels (B2B-16)', () => {
  const code = (levels: [number, number][], retail?: (n: number) => number) => {
    try { checkLevels(levels.map(([minQty, unitPrice]) => ({ minQty, unitPrice })), retail); return 'ok'; } catch (e) { return ((e as UnprocessableEntityException).getResponse() as { code: string }).code; }
  };
  it('needs rising quantities and falling prices', () => {
    expect(code([[10, 100], [50, 90], [100, 80.5]])).toBe('ok');
    expect(code([[10, 100], [10, 90]])).toBe('QUANTITY_ORDER');
    expect(code([[10, 100], [20, 100]])).toBe('PRICE_ORDER');
  });
  it('must be cheaper than the normal price for the same quantity', () => {
    const retail = (n: number) => (n >= 50 ? 85 : 100);
    expect(code([[10, 99.99], [50, 84.99]], retail)).toBe('ok');
    expect(code([[10, 100]], retail)).toBe('ABOVE_RETAIL');
    expect(code([[10, 99], [50, 85]], retail)).toBe('ABOVE_RETAIL');
  });
});

describe('Who fits a buying requirement (B2B-19, B2B-21)', () => {
  it('compares the main word of the product', () => {
    expect(sameProduct('Fresh tomatoes', 'Organic Tomato 1 kg')).toBe(true);
    expect(sameProduct('Reed baskets, large', 'Reed Basket')).toBe(true);
    expect(sameProduct('Baskets for flowers', 'Reed Basket')).toBe(true);
    expect(sameProduct('Baskets for flowers', 'Flower vase')).toBe(false);
    expect(sameProduct('Tomato', 'Potato')).toBe(false);
    expect(sameProduct('තක්කාලි', 'නැවුම් තක්කාලි')).toBe(true);
    expect(sameProduct('தக்காளி', 'புதிய தக்காளி')).toBe(true);
    expect(sameProduct('100', '100')).toBe(false);
  });
  const need: Wanted = { item: 'Tomatoes', categoryId: 'veg', districtId: 1, quantity: '100.000', unit: 'kg', frequency: Frequency.Weekly };
  const farm = (x: Partial<Supplier> = {}): Supplier => ({ categoryIds: ['veg'], districtId: 7, reach: new Set([1]), products: [{ name: 'Tomato', categoryId: 'veg' }], offers: [], ...x });
  const offer = (capacity: number | null, unit = 'kg') => [{ names: ['Tomato'], unit, capacity }];
  it('is good only with the same category, product, place and enough capacity', () => {
    expect(match(need, farm())).toMatchObject({ good: true, near: false });
    expect(match(need, farm({ categoryIds: ['food'] }))).toBeNull();
    expect(match(need, farm({ reach: new Set() }))).toBeNull();
    expect(match(need, farm({ reach: new Set(), districtId: 1 }))).toMatchObject({ good: true, near: true });
    expect(match(need, farm({ products: [{ name: 'Carrot', categoryId: 'veg' }] }))).toMatchObject({ good: false, sells: null });
  });
  it('compares the capacity of a month, only in the same unit', () => {
    expect(match(need, farm({ offers: offer(400) }))).toMatchObject({ good: true, capacity: 400 });
    expect(match(need, farm({ offers: offer(399) }))).toMatchObject({ good: false, enough: false });
    expect(match(need, farm({ offers: offer(5, 'box') }))).toMatchObject({ good: true, capacity: null });
    expect(match(need, farm({ offers: offer(null) }))).toMatchObject({ good: true });
  });
});
