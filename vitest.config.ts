import { defineConfig } from 'vitest/config';

// Fast tests. They need no database.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: { globals: true, root: './', include: ['test/**/*.spec.ts', 'src/**/*.spec.ts'] },
});
