import 'dotenv/config';
import { defineConfig } from 'vitest/config';

// Tests run against TEST_DATABASE_URL when set (a dedicated, disposable test
// database), otherwise DATABASE_URL (what CI provisions). Injecting it via
// `test.env` makes every worker use the same database the globalSetup migrates.
const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.mjs'],
    globals: true,
    clearMocks: true,
    globalSetup: ['./tests/globalSetup.ts'],
    ...(databaseUrl ? { env: { DATABASE_URL: databaseUrl } } : {}),
  },
});
