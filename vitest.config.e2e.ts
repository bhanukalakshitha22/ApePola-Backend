import { defineConfig } from 'vitest/config';

import { WORKERS } from './test/create-database.js';

// Tests the real API with PostgreSQL, Redis and file storage. Start them first:  docker compose up -d postgres redis azurite
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true, root: './', include: ['test/**/*.e2e-spec.ts'], globalSetup: './test/create-database.ts', setupFiles: './test/own-database.ts', maxWorkers: WORKERS, testTimeout: 20_000, hookTimeout: 30_000,
    env: {
      NODE_ENV: 'test', DATABASE_URL: 'postgres://apepola:apepola@localhost:5433/apepola_test', REDIS_URL: 'redis://localhost:6380/1',
      JWT_SECRET: 'only-for-tests-only-for-tests-only-for-tests', CODE_SECRET: 'also-only-for-tests-also-only-for-tests-also',
      // Always the local copy, so tests never touch the real Azure account in .env.
      AZURE_STORAGE_CONNECTION_STRING: 'UseDevelopmentStorage=true', AZURE_BLOB_PUBLIC_URL: '',
      SMTP_HOST: 'localhost', SMTP_PORT: '1025', SMTP_FROM: 'test@apepola.lk', SMTP_USER: '', NOTIFY_USER_ID: '', NOTIFY_API_KEY: '', NOTIFY_SENDER_ID: '', TRUST_PROXY: '0',
      // Not real. The tests answer in the place of PayHere.
      API_URL: 'https://api.example.lk', PAYHERE_MODE: 'sandbox', PAYHERE_MERCHANT_ID: '1210000', PAYHERE_MERCHANT_SECRET: 'test-secret', PAYHERE_APP_ID: 'test-app', PAYHERE_APP_SECRET: 'test-app-secret', PAYHERE_QR_METHOD: '',
      BANK_NAME: 'Test Bank', BANK_BRANCH: 'Colombo', BANK_ACCOUNT_NAME: 'ApePola', BANK_ACCOUNT_NUMBER: '1000200030',
    },
  },
});
