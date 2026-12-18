import { defineConfig } from 'vitest/config';

/** SDK core regression suite. Live DB/cloud suites and UI hooks run separately. */
export default defineConfig({
  test: {
    name: 'sapling-sdk',
    include: [
      'tests/*.test.mjs',
      'platforms/podium/tests/fixtures/*.test.mjs',
      'packages/mcp/tests/*.test.mjs',
      'packages/middleware/tests/*.test.mjs',
      'packages/observability/tests/*.test.mjs',
    ],
    exclude: ['**/node_modules/**', '**/dist/**', '**/coverage/**'],
    environment: 'node',
    pool: 'forks',
    maxWorkers: 2,
    fileParallelism: true,
    isolate: true,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    clearMocks: true,
    restoreMocks: true,
    unstubGlobals: true,
    coverage: {
      provider: 'v8',
      enabled: false,
      reportsDirectory: './coverage',
      reporter: ['text-summary', 'json-summary', 'lcov', 'html'],
      // Tests import tsc-emitted NodeNext modules; measure what actually executes.
      // TypeScript source maps are emitted by the workspace build.
      include: ['packages/**/dist/**/*.{js,mjs}'],
      // Unmodified third-party implementations have their own upstream suites.
      exclude: [
        '**/*.d.ts',
        '**/*.test.*',
        '**/node_modules/**',
        'packages/utils/dist/{slugify,currency,decimal,camelcase,nanoid,lodash,marked,rrule,qrcode,dayjs}/**',
        'packages/security/dist/{bcrypt,cors,dompurify,jwt,helmet}/**',
      ],
      // Rounded down from CI run 46399016991: 58.56 / 51.43 / 44.06 / 61.62.
      // Ratchet upward only with measured evidence; never use as a readiness score.
      thresholds: { statements: 58, branches: 51, functions: 44, lines: 61 },
    },
  },
});
