import { Injectable, Logger } from '@nestjs/common';
import { env } from '../../config/env.js';

/** Notify.lk SMS. Without NOTIFY_ settings the message is only written to the log, for your own computer. */
@Injectable()
export class SmsService {
  private readonly log = new Logger(SmsService.name);

  /** `to` is written as 94771234567. */
  async send(to: string, message: string) {
    if (!env.NOTIFY_USER_ID || !env.NOTIFY_API_KEY || !env.NOTIFY_SENDER_ID) {
      this.log.warn(`SMS not sent, no NOTIFY_ settings. To ${to}: ${message}`);
      return;
    }
    const unicode = [...message].some((c) => c.charCodeAt(0) > 127);
    // Sent in the body, so the key never appears in a web address or a server log.
    const body = new URLSearchParams({ user_id: env.NOTIFY_USER_ID, api_key: env.NOTIFY_API_KEY, sender_id: env.NOTIFY_SENDER_ID, to, message, ...(unicode && { type: 'unicode' }) });
    const res = await fetch('https://app.notify.lk/api/v1/send', { method: 'POST', body, signal: AbortSignal.timeout(15_000) });
    const data = (await res.json().catch(() => ({}))) as { status?: string };
    if (!res.ok || data.status !== 'success') throw new Error(`Notify.lk did not accept the SMS (HTTP ${res.status}, status ${data.status ?? 'unknown'})`);
  }
}
