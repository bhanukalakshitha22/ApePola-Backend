import { existsSync } from 'node:fs';
import { z } from 'zod';

if (existsSync('.env')) process.loadEnvFile('.env');

const optional = z.string().optional().transform((v) => v || undefined);
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  WEB_URL: z.url().default('http://localhost:3000'),
  /** How many proxies stand in front of the API. Needed to see the visitor's real IP address. */
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  CODE_SECRET: z.string().min(32),
  AZURE_STORAGE_CONNECTION_STRING: z.string().min(1),
  /** Only when browsers reach the files at another address than the API does (local Docker, or a CDN). */
  AZURE_BLOB_PUBLIC_URL: optional,
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: optional,
  SMTP_PASSWORD: optional,
  SMTP_FROM: z.string().min(1),
  NOTIFY_USER_ID: optional,
  NOTIFY_API_KEY: optional,
  NOTIFY_SENDER_ID: optional,
  /** The public address of this API, for example https://api.apepola.lk. PayHere sends its messages there. */
  API_URL: z.string().optional().transform((v) => v?.replace(/\/$/, '') || undefined),
  /** "sandbox" is for tests. No real money moves. */
  PAYHERE_MODE: z.enum(['sandbox', 'live']).default('sandbox'),
  PAYHERE_MERCHANT_ID: optional,
  PAYHERE_MERCHANT_SECRET: optional,
  /** Reads the real fees and gives money back. */
  PAYHERE_APP_ID: optional,
  PAYHERE_APP_SECRET: optional,
  /** Opens the QR page at once. Ask PayHere for the right word. Empty: the customer chooses on PayHere's page. */
  PAYHERE_QR_METHOD: optional,
  /** ApePola's own account, shown to customers who pay by bank transfer. */
  BANK_NAME: optional,
  BANK_BRANCH: optional,
  BANK_ACCOUNT_NAME: optional,
  BANK_ACCOUNT_NUMBER: optional,
  TERMS_VERSION: z.string().default('2026-12'),
});

function load() {
  const r = schema.safeParse(process.env);
  // Only the names are printed, never the values.
  if (!r.success) throw new Error(`Check these settings in .env: ${r.error.issues.map((i) => `${i.path.join('.')} (${i.message})`).join(', ')}`);
  const e = r.data;
  if (e.NODE_ENV === 'production') {
    if (!e.NOTIFY_USER_ID || !e.NOTIFY_API_KEY || !e.NOTIFY_SENDER_ID) throw new Error('Production needs the NOTIFY_ settings to send SMS codes.');
    if (e.PAYHERE_MERCHANT_ID && e.PAYHERE_MODE !== 'live') throw new Error('Production needs PAYHERE_MODE=live. With "sandbox", customers get products without paying.');
    if (e.JWT_SECRET.startsWith('change-me') || e.CODE_SECRET.startsWith('change-me')) throw new Error('Set your own JWT_SECRET and CODE_SECRET.');
  }
  return e;
}
export const env = load();
export const isProduction = env.NODE_ENV === 'production';
