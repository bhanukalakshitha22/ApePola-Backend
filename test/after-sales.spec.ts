import { rating } from '../src/common/ratings.js';
import { fileName } from '../src/common/files.js';
import { RequestStatus as S, ShownStatus } from '../src/modules/custom-orders/enums/custom-orders.enums.js';
import { canChange, canOffer, isTooSoon, offerTotals, shownStatus } from '../src/modules/custom-orders/validators/custom-rules.js';
import { percent, period, toCsv } from '../src/modules/reports/validators/report-rules.js';
import { ReturnReason as R } from '../src/modules/returns/enums/returns.enums.js';
import { commissionPart, itemUntil, needsPhoto, refundParts } from '../src/modules/returns/validators/return-rules.js';

const now = new Date('2026-12-25T06:00:00Z');
const parcel = { productsTotal: '3000.00', productsDiscount: '300.00', deliveryCharge: '200.00', deliveryDiscount: '0.00', commission: '240.00' };
const m = (c: number) => (c / 100).toFixed(2);

describe('Return rules (RET, D4)', () => {
  it('gives fresh food one day, also inside a mixed parcel', () => {
    expect(itemUntil(now, true).toISOString()).toBe('2026-12-26T06:00:00.000Z');
    expect(itemUntil(now, false).toISOString()).toBe('2027-01-01T06:00:00.000Z');
    expect([needsPhoto(R.Damaged, false), needsPhoto(R.Quality, false), needsPhoto(R.Wrong, false), needsPhoto(R.Missing, true)]).toEqual([true, true, false, true]);
  });
  it('gives back what was paid, and takes the full price from the seller when ApePola paid the discount', () => {
    const one = refundParts(parcel, { unitPrice: '1000.00' }, 1, [], {});
    expect([m(one.amount), m(one.sellerProducts), one.isPartial, one.deliveryAmount]).toEqual(['900.00', '1000.00', false, 0]);
    const part = refundParts(parcel, { unitPrice: '1000.00' }, 1, [], { amount: 450, withDelivery: true });
    expect([part.isPartial, m(part.sellerProducts), m(part.deliveryAmount)]).toEqual([true, '500.00', '200.00']);
    expect(refundParts(parcel, { unitPrice: '1000.00' }, 1, [], { amount: 900.01 }).tooMuch).toBe(true);
    // The delivery was given back before.
    expect(refundParts(parcel, { unitPrice: '1000.00' }, 1, [{ amount: '900', sellerProducts: '1000', withDelivery: true }], { withDelivery: true }).deliveryAmount).toBe(0);
  });
  it('gives nothing to the customer when a code paid for everything, but still takes back the sale', () => {
    const x = refundParts({ ...parcel, productsDiscount: '3000.00' }, { unitPrice: '1000.00' }, 3, [], {});
    expect([x.amount, m(x.sellerProducts)]).toEqual([0, '3000.00']);
  });
  it('never gives back more than was paid, whatever the parts are', () => {
    for (let i = 0; i < 3000; i++) {
      const lines = Array.from({ length: 1 + (i % 4) }, () => ({ unitPrice: ((1 + Math.floor(Math.random() * 50_000)) / 100).toFixed(2), quantity: 1 + Math.floor(Math.random() * 5) }));
      const total = lines.reduce((n, l) => n + Math.round(Number(l.unitPrice) * 100) * l.quantity, 0);
      const discount = Math.floor(Math.random() * (total + 1));
      const commission = Math.round(total * 0.08);
      const p = { productsTotal: m(total), productsDiscount: m(discount), deliveryCharge: '0', deliveryDiscount: '0', commission: m(commission) };
      const earlier: { amount: string; sellerProducts: string; withDelivery: boolean }[] = [];
      let [paid, sale, back] = [0, 0, 0];
      for (const l of lines) for (let k = 0; k < l.quantity; k++) {
        const x = refundParts(p, l, 1, earlier, {});
        back += commissionPart(p, x.sellerProducts, sale);
        paid += x.amount; sale += x.sellerProducts;
        earlier.push({ amount: m(x.amount), sellerProducts: m(x.sellerProducts), withDelivery: false });
      }
      expect(paid).toBeLessThanOrEqual(total - discount);
      expect(total - discount - paid).toBeLessThanOrEqual(earlier.length);
      expect([sale, back]).toEqual([total, commission]);
    }
  });
});

describe('Custom order rules (CUS)', () => {
  it('shows an ended offer and a paid order (CUS-09)', () => {
    expect(shownStatus(S.AwaitingCustomer, '2026-12-25', null, now)).toBe(S.AwaitingCustomer);
    expect(shownStatus(S.AwaitingCustomer, '2026-12-24', null, now)).toBe(ShownStatus.OfferExpired);
    // The day changes at midnight in Sri Lanka, not in London.
    expect(shownStatus(S.AwaitingCustomer, '2026-12-25', null, new Date('2026-12-25T18:31:00Z'))).toBe(ShownStatus.OfferExpired);
    expect(shownStatus(S.WaitingPayment, '2026-12-24', 'open', now)).toBe(S.WaitingPayment);
    expect(shownStatus(S.WaitingPayment, '2026-12-24', 'paid', now)).toBe(ShownStatus.OrderCreated);
    expect(shownStatus(S.WaitingPayment, '2026-12-24', 'cancelled', now)).toBe(ShownStatus.OfferExpired);
    expect([canOffer(S.WaitingPayment), canOffer(S.Cancelled), canOffer(ShownStatus.OfferExpired), canChange(S.WaitingPayment), canChange(S.OfferRejected)]).toEqual([false, false, true, false, true]);
  });
  it('warns about a day that is too soon, and adds up the offer', () => {
    expect([isTooSoon('2027-01-03', 10, now), isTooSoon('2027-01-04', 10, now)]).toEqual([true, false]);
    expect(offerTotals({ quantity: 3, unitPrice: 0.1, deliveryCharge: 0.2 })).toEqual({ productsTotal: '0.30', deliveryTotal: '0.20', total: '0.50' });
  });
});

describe('Ratings, files and reports', () => {
  it('shows the average with one decimal, and nothing without reviews', () => {
    expect([rating({ reviewCount: 0, reviewStars: 0 }), rating({ reviewCount: 3, reviewStars: 14 })]).toEqual([{ average: null, count: 0 }, { average: 4.7, count: 3 }]);
  });
  it('cleans file names', () => { expect([fileName('../a:b.png'), fileName(Buffer.from('අපේ.pdf').toString('latin1'))]).toEqual(['.._a_b.png', 'අපේ.pdf']); });
  it('uses the last 30 days, and refuses wrong dates', () => {
    expect(period(undefined, undefined, now)).toEqual({ from: '2026-11-26', to: '2026-12-25' });
    for (const [a, b] of [['2026-12-02', '2026-12-01'], ['2020-01-01', '2026-01-01']]) expect(() => period(a, b)).toThrow();
    expect([percent(1, 3), percent(0, 0)]).toEqual([33.3, 0]);
  });
  it('writes a CSV that Excel can read, and never a formula from a shop name', () => {
    expect(toCsv(['A', 'B'], [['=1+1', -5.5], ['x "y", z', null], ['+94', '-12.00'], ['@a', 'අපේ']])).toBe('\uFEFFA,B\r\n\'=1+1,-5.5\r\n"x ""y"", z",\r\n\'+94,-12.00\r\n\'@a,අපේ\r\n');
  });
});
