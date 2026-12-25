import { createHash, timingSafeEqual } from 'node:crypto';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { env } from '../../config/env.js';

const md5 = (s: string) => createHash('md5').update(s).digest('hex').toUpperCase();
export type Buyer = { name: string; email: string; phone: string; address: string; city: string };
export type Found = { gatewayRef: string; status: string; amount: string; currency: string; fee: string | null; method: string | null };
/** `sure: false` means that PayHere did not answer, so the money may or may not be on its way. */
export type RefundResult = { ok: true; reference: string } | { ok: false; sure: boolean; message: string };

/** PayHere (https://support.payhere.lk). Card details go straight to PayHere, never through this server (PAY-08). */
@Injectable()
export class PayHereService {
  private readonly base = env.PAYHERE_MODE === 'live' ? 'https://www.payhere.lk' : 'https://sandbox.payhere.lk';
  private token: { value: string; until: number } | null = null;

  get canPay() { return !!env.PAYHERE_MERCHANT_ID && !!env.PAYHERE_MERCHANT_SECRET && !!env.API_URL; }
  /** Needed to read fees and to give money back. */
  get canAsk() { return !!env.PAYHERE_APP_ID && !!env.PAYHERE_APP_SECRET; }
  private get secret() { return md5(env.PAYHERE_MERCHANT_SECRET!); }

  /** The website sends these fields to `url` as a form. The hash stops anyone from changing the amount. */
  checkout(p: { reference: string; amount: string; title: string; buyer: Buyer; returnUrl: string; cancelUrl: string; qr: boolean }) {
    if (!this.canPay) throw new ServiceUnavailableException({ code: 'ONLINE_PAYMENT_OFF', message: 'Online payment is not possible now.' });
    const id = env.PAYHERE_MERCHANT_ID!;
    // PayHere refuses emojis and code in names.
    const clean = (s: string) => s.replace(/[^\p{L}\p{M}\p{N} .,'/-]/gu, ' ').trim() || '-';
    const [first, ...rest] = clean(p.buyer.name).split(/\s+/);
    return {
      url: `${this.base}/pay/checkout`,
      fields: {
        merchant_id: id, return_url: p.returnUrl, cancel_url: p.cancelUrl, notify_url: `${env.API_URL}/api/payhere/notify`, order_id: p.reference, items: p.title, currency: 'LKR', amount: p.amount,
        first_name: first, last_name: rest.join(' ') || '-', email: p.buyer.email, phone: p.buyer.phone, address: clean(p.buyer.address), city: clean(p.buyer.city), country: 'Sri Lanka',
        hash: md5(id + p.reference + p.amount + 'LKR' + this.secret), ...(p.qr && env.PAYHERE_QR_METHOD && { payment_method: env.PAYHERE_QR_METHOD }),
      } as Record<string, string>,
    };
  }

  /** Only PayHere and this server know the secret, so a right signature proves who sent the message (PAY-02). */
  isGenuine(m: Record<string, unknown>) {
    if (!this.canPay || m.merchant_id !== env.PAYHERE_MERCHANT_ID || typeof m.md5sig !== 'string') return false;
    const [a, b] = [md5(`${m.merchant_id}${m.order_id}${m.payhere_amount}${m.payhere_currency}${m.status_code}${this.secret}`), m.md5sig.toUpperCase()].map((s) => Buffer.from(s));
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /** Every payment that PayHere has for this reference, with the real fee (SET-08). */
  async find(reference: string): Promise<Found[]> {
    const r = await this.call(`/merchant/v1/payment/search?order_id=${encodeURIComponent(reference)}`);
    if (r.status === -1 && !r.data) return [];
    if (!Array.isArray(r.data)) throw new Error(`PayHere: ${r.msg ?? r.error ?? 'unknown answer'}`);
    return r.data.map((d: any) => ({
      gatewayRef: String(d.payment_id), status: String(d.status), currency: String(d.currency), amount: String(d.amount_detail?.gross ?? d.amount),
      fee: d.amount_detail?.fee == null ? null : String(d.amount_detail.fee), method: d.payment_method?.method ?? null,
    }));
  }
  async refund(gatewayRef: string, amount: string, description: string): Promise<RefundResult> {
    try { await this.login(); } catch (e) { return { ok: false, sure: true, message: (e as Error).message }; }
    try {
      const r = await this.call('/merchant/v1/payment/refund', { payment_id: gatewayRef, description, amount });
      if (r.status === 1) return { ok: true, reference: String(r.data) };
      return { ok: false, sure: [0, -1, -2].includes(r.status) || r.error === 'invalid_token', message: String(r.msg ?? r.error_description ?? r.error ?? 'Unknown answer') };
    } catch (e) { return { ok: false, sure: false, message: (e as Error).message }; }
  }

  private async login() {
    if (!this.canAsk) throw new Error('PAYHERE_APP_ID and PAYHERE_APP_SECRET are missing');
    if (this.token && this.token.until > Date.now()) return this.token.value;
    const res = await fetch(`${this.base}/merchant/v1/oauth/token`, {
      method: 'POST', body: new URLSearchParams({ grant_type: 'client_credentials' }), signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Basic ${Buffer.from(`${env.PAYHERE_APP_ID}:${env.PAYHERE_APP_SECRET}`).toString('base64')}` },
    });
    const t = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
    if (!t.access_token) throw new Error(`PayHere did not accept the App ID (HTTP ${res.status})`);
    this.token = { value: t.access_token, until: Date.now() + ((t.expires_in ?? 60) - 30) * 1000 };
    return this.token.value;
  }
  private async call(path: string, body?: object): Promise<any> {
    const token = await this.login();
    const res = await fetch(this.base + path, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
    if (res.status === 401) this.token = null;
    return res.json();
  }
}
