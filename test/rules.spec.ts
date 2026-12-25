import { parseContact } from '../src/common/validators/index.js';
import { ApplicationStatus as S, BusinessKind as K, CheckStatus as C, DocumentType as D } from '../src/modules/sellers/enums/sellers.enums.js';
import { badgeOf, checkStep, isVerified, requiredDocuments } from '../src/modules/sellers/validators/application-rules.js';

describe('Rules', () => {
  it('understands every way to write a mobile number', () => {
    for (const x of ['0771234567', '771234567', '+94 77 123 4567', '94771234567', '0094771234567', '077-1234567']) expect(parseContact(x)).toEqual({ channel: 'sms', value: '94771234567' });
    expect(parseContact(' Kumari@Example.LK ')).toEqual({ channel: 'email', value: 'kumari@example.lk' });
    for (const x of ['0112345678', '07712345', 'kumari@', 'a b@c.lk', '', null, 5]) expect(parseContact(x)).toBeNull();
  });
  it('gives a badge only from approved documents (SEL-09)', () => {
    const doc = (type: D, status: C) => ({ type, status });
    expect(badgeOf([])).toBe('none');
    expect(badgeOf([doc(D.Br, C.Approved)])).toBe('none');
    expect(badgeOf([doc(D.Nic, C.Approved), doc(D.Br, C.Pending)])).toBe('identity');
    expect(badgeOf([doc(D.Nic, C.Approved), doc(D.Br, C.Approved)])).toBe('business');
    expect(isVerified(K.Registered, [doc(D.Nic, C.Approved)])).toBe(false);
    expect(isVerified(K.Individual, [doc(D.Nic, C.Approved)])).toBe(true);
  });
  it('asks for the right documents', () => {
    expect(requiredDocuments(K.Individual, true)).toEqual(['nic', 'bank_proof']);
    expect(requiredDocuments(K.Registered, false)).toEqual(['nic', 'br']);
  });
  it('allows only the agreed status changes (SEL-04)', () => {
    expect(() => checkStep(S.UnderReview, S.Approved)).not.toThrow();
    expect(() => checkStep(S.Submitted, S.Approved)).toThrow();
    expect(() => checkStep(S.Rejected, S.Approved)).toThrow();
    expect(() => checkStep(S.Approved, S.Rejected)).toThrow();
  });
});
