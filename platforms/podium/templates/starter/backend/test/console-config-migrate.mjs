// Offline rehearsals only. Existing pg dependency; no production runtime cutover.
import pg from 'pg';
import {
  inspectConsoleConfigMigration,
  importConsoleConfigSnapshot,
} from '../../../../console/dist/server/postgres-config-migration.js';
import { migratePostgres } from '../../../../console/dist/server/postgres-repository.js';
const [action, file, digest] = process.argv.slice(2);
if (!file || !['inspect', 'rehearse'].includes(action))
  throw Error(
    'Usage: console-config-migrate.mjs inspect SNAPSHOT | rehearse SNAPSHOT REVIEWED_DIGEST',
  );
if (action === 'inspect') {
  if (digest) throw Error('Unexpected digest');
  console.log(JSON.stringify(inspectConsoleConfigMigration(file), null, 2));
} else {
  const raw = process.env.SAPLINGS_CONSOLE_TEST_DATABASE_URL;
  if (
    process.env.SAPLINGS_CONSOLE_POSTGRES_TEST !== '1' ||
    !raw ||
    !/^[a-f0-9]{64}$/.test(digest ?? '')
  )
    throw Error('Reviewed digest and disposable database opt-in required');
  const url = new URL(raw);
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    !/^\/saplings_console_test_[a-z0-9_]{1,40}$/.test(url.pathname) ||
    url.search ||
    url.hash
  )
    throw Error('Dedicated local saplings_console_test_* database required');
  // Validate before creating or modifying any destination schema.
  if (inspectConsoleConfigMigration(file).digest !== digest)
    throw Error('Reviewed snapshot digest mismatch');
  const pool = new pg.Pool({
    connectionString: raw,
    connectionTimeoutMillis: 3000,
    statement_timeout: 10000,
    max: 2,
  });
  try {
    await migratePostgres(pool);
    console.log(JSON.stringify(await importConsoleConfigSnapshot(pool, file, digest), null, 2));
  } finally {
    await pool.end();
  }
}
