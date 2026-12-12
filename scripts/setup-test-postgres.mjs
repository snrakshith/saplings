// Disposable CI database only. Never run against production.
import pg from 'pg';
import { readFile, readdir } from 'node:fs/promises';
if (!process.env.TEST_ADMIN_DATABASE_URL) throw Error('TEST_ADMIN_DATABASE_URL required');
const db = new pg.Client({ connectionString: process.env.TEST_ADMIN_DATABASE_URL });
await db.connect();
try {
  const directory = 'packages/adapters/migrations/drizzle';
  const migrations = (await readdir(directory))
    .filter((name) => /^\d{4}_.+\.sql$/.test(name))
    .sort();
  if (!migrations.length) throw Error('No PostgreSQL migrations found');
  for (const path of migrations) await db.query(await readFile(directory + '/' + path, 'utf8'));
  await db.query(
    "CREATE ROLE sapling_test_app LOGIN PASSWORD 'sapling_ci_only' NOSUPERUSER NOBYPASSRLS",
  );
  await db.query(
    'GRANT USAGE ON SCHEMA public TO sapling_test_app; GRANT SELECT, INSERT, UPDATE, DELETE ON sapling_records TO sapling_test_app',
  );
} finally {
  await db.end();
}
