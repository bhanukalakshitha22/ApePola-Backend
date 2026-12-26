import { defineConfig } from 'vitest/config';

// Fast tests. They need no database.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true, root: './', include: ['test/**/*.spec.ts', 'src/**/*.spec.ts'],
    // Invented settings, so the tests also run without a .env, such as on GitHub. Nothing connects to them.
    env: {
      NODE_ENV: 'test', DATABASE_URL: 'postgres://nobody@localhost:1/none', REDIS_URL: 'redis://localhost:1', JWT_SECRET: 'only-for-tests-only-for-tests-only-for-tests', CODE_SECRET: 'also-only-for-tests-also-only-for-tests-also',
      AZURE_STORAGE_CONNECTION_STRING: 'UseDevelopmentStorage=true', SMTP_HOST: 'localhost', SMTP_FROM: 'test@apepola.lk',
    },
  },
});
