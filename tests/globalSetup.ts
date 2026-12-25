import 'dotenv/config';
import { execFileSync } from 'node:child_process';

/**
 * Vitest global setup: bring the test database's schema up to date before the
 * suite runs, so a newly-added migration can never silently break tests (which
 * is exactly how the notifications tests started failing).
 *
 * Test database selection:
 *   - TEST_DATABASE_URL, when set, is used and wins — point this at a dedicated,
 *     disposable test database so the suite never runs against your dev data.
 *   - Otherwise DATABASE_URL is used (this is what CI does: it provisions a
 *     throwaway Postgres and sets DATABASE_URL to it).
 *
 * After migrating, the idempotent meal seed (prisma/seed.ts) runs so tests that
 * rely on the global meal catalog work against a freshly-created database.
 *
 * Safety: `prisma migrate deploy` and the seed both write to the database. We
 * refuse to run either against anything that isn't an obviously-local host, so
 * a misconfigured DATABASE_URL (e.g. a production/Neon URL) can never be
 * migrated or seeded by the tests.
 */

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0']);

function isLocalHost(hostname: string): boolean {
  // An empty hostname means a Unix-domain socket connection — always local.
  return hostname === '' || LOCAL_HOSTS.has(hostname);
}

export default function setup(): void {
  const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      '[test globalSetup] No test database configured. Set TEST_DATABASE_URL (preferred) or DATABASE_URL.',
    );
  }

  let hostname: string;
  try {
    hostname = new URL(databaseUrl).hostname;
  } catch {
    throw new Error('[test globalSetup] TEST_DATABASE_URL/DATABASE_URL is not a valid URL.');
  }

  if (!isLocalHost(hostname)) {
    throw new Error(
      `[test globalSetup] Refusing to run "prisma migrate deploy" against non-local database host "${hostname}". ` +
        'Tests mutate the schema; point TEST_DATABASE_URL at a local, disposable test database.',
    );
  }

  // Ensure migrate deploy (and this process, if anything reads it) targets the
  // resolved URL. Worker processes get the same value via vitest `test.env`.
  process.env.DATABASE_URL = databaseUrl;

  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: databaseUrl },
  });

  // Seed the global meal catalog — several tests depend on it. The seed is
  // idempotent (stable-UUID upserts), so re-running it every suite is safe.
  // The ADMIN_* vars are blanked so the seed never creates an admin user in the
  // test database; dotenv does not override variables that are already set,
  // even to an empty string, so the seed's own `dotenv/config` can't refill them.
  execFileSync('npx', ['tsx', 'prisma/seed.ts'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      ADMIN_NAME: '',
      ADMIN_EMAIL: '',
      ADMIN_PASSWORD: '',
    },
  });
}
