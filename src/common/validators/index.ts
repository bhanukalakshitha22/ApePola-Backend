import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength, registerDecorator } from 'class-validator';

export const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/** Words from a person: trimmed, not empty, and not too long. */
export const Text = (max: number) => (target: object, key: string) => { Trim()(target, key); IsString()(target, key); IsNotEmpty()(target, key); MaxLength(max)(target, key); };
/** A web address has only text, so "true" must become true. */
export const QueryBoolean = () => Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value));

export type Contact = { channel: 'email' | 'sms'; value: string };
/** Accepts an email or a Sri Lankan mobile number (0771234567, 771234567, +94 77 123 4567). Returns null for anything else. */
export function parseContact(input: unknown): Contact | null {
  if (typeof input !== 'string' || input.length > 254) return null;
  const v = input.trim();
  if (/^[^\s@<>,;"']+@[^\s@<>,;"']+\.[^\s@<>,;"'.]{2,}$/.test(v)) return { channel: 'email', value: v.toLowerCase() };
  const m = v.replace(/[\s-]/g, '').match(/^(?:\+94|0094|94|0)?(7\d{8})$/);
  return m ? { channel: 'sms', value: `94${m[1]}` } : null;
}
const rule = (name: string, message: string, ok: (v: unknown) => boolean) => (target: object, propertyName: string) =>
  registerDecorator({ name, target: target.constructor, propertyName, options: { message }, validator: { validate: ok } });

export const IsContact = () => (rule('isContact', 'Enter an email or a Sri Lankan mobile number.', (v) => !!parseContact(v)));
export const IsMobile = () => (rule('isMobile', 'Enter a Sri Lankan mobile number.', (v) => parseContact(v)?.channel === 'sms'));
export const toMobile = () => Transform(({ value }) => { const c = parseContact(value); return c?.channel === 'sms' ? c.value : value; });
