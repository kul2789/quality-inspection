import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Tests import @qi/shared from source, so they never run against a stale build.
const sharedSource = fileURLToPath(new URL('./packages/shared/src/index.ts', import.meta.url));
const resolve = { alias: { '@qi/shared': sharedSource } };

export default defineConfig({
  test: {
    projects: [
      {
        test: { name: 'shared', root: 'packages/shared', include: ['src/**/*.test.ts'] },
      },
      {
        resolve,
        test: { name: 'api-unit', root: 'apps/api', include: ['src/**/*.test.ts'] },
      },
      {
        resolve,
        test: {
          name: 'api-integration',
          root: 'apps/api',
          include: ['test/**/*.int.test.ts'],
          globalSetup: ['test/global-setup.ts'],
          // All files share one test database.
          fileParallelism: false,
        },
      },
      'apps/web/vite.config.ts',
    ],
  },
});
