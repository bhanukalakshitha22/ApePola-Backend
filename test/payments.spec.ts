import 'reflect-metadata';
import { validateSync } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { NotificationEvent } from '../src/modules/notifications/enums/notification-event.enum.js';
import { messageText } from '../src/modules/notifications/services/message-texts.js';
import { BankReferenceDto } from '../src/modules/payments/dtos/payments.dto.js';
import { feePart, payBy } from '../src/modules/settlements/validators/settlement-rules.js';

describe('Money rules', () => {
  it('divides the fee, so all parts together are exactly the fee (4.4)', () => {
    for (let n = 0; n < 2000; n++) {
      const parts = Array.from({ length: 1 + (n % 7) }, () => Math.floor(Math.random() * 1_000_000));
      const total = parts.reduce((a, b) => a + b, 0);
      const fee = Math.floor(total * 0.033);
      let before = 0, sum = 0;
      for (const p of parts) { const x = feePart(fee, before, p, total); expect(Math.abs(x - (fee * p) / (total || 1))).toBeLessThanOrEqual(1); sum += x; before += p; }
      expect(sum).toBe(fee);
    }
    expect(feePart(0, 0, 0, 0)).toBe(0);
  });
  it('counts 3 working days in Sri Lanka time (D3)', () => {
    expect(payBy(new Date('2026-12-21T06:00:00Z'))).toBe('2026-12-24'); // Monday
    expect(payBy(new Date('2026-12-24T06:00:00Z'))).toBe('2026-12-29'); // Thursday
    expect(payBy(new Date('2026-12-26T06:00:00Z'))).toBe('2026-12-30'); // Saturday
    expect(payBy(new Date('2026-12-20T20:00:00Z'))).toBe('2026-12-24'); // Sunday in London, Monday in Colombo
  });
  it('sees the same bank reference in different writing (PAY-06)', () => {
    const read = (v: string) => { const d = plainToInstance(BankReferenceDto, { bankReference: v }); return validateSync(d).length ? null : d.bankReference; };
    expect(['BOC 123-456', 'boc123456', ' b.o.c/123 456 '].map(read)).toEqual(['BOC123456', 'BOC123456', 'BOC123456']);
    expect(read('--')).toBeNull();
  });
  it('has every new message in three languages', () => {
    for (const e of Object.values(NotificationEvent)) for (const l of ['en', 'si', 'ta'] as const) {
      const t = messageText(e, l, { kind: 'LATE', hidden: '2', how: 'bank' });
      expect(t.title, `${e} ${l}`).toBeTruthy();
      if (l === 'si') expect(t.title + t.body, e).toMatch(/[඀-෿]/);
      if (l === 'ta') expect(t.title + t.body, e).toMatch(/[஀-௿]/);
    }
  });
});
