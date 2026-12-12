import pg from 'pg';
import { runWebsitePostgresContract } from '../platforms/podium/tests/postgres-website-delivery-contract.mjs';
import { runRuntimePostgresContract } from '../platforms/podium/tests/postgres-runtime-delivery-contract.mjs';
if (process.env.SAPLINGS_DISPOSABLE_DELIVERY_POSTGRES !== 'yes')
  throw Error('Explicit disposable database confirmation required.');
const raw = process.env.SAPLINGS_DELIVERY_POSTGRES_URL;
if (!raw) throw Error('Disposable PostgreSQL URL required.');
const url = new URL(raw);
if (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1')
  throw Error('Only local disposable PostgreSQL allowed.');
if (url.pathname !== '/saplings_delivery_test')
  throw Error('Dedicated delivery test database required.');
const a = new pg.Pool({ connectionString: raw, max: 4 }),
  b = new pg.Pool({ connectionString: raw, max: 4 });
try {
  await runWebsitePostgresContract(a, b);
  await runRuntimePostgresContract(a, b);
  console.log('Delivery PostgreSQL contracts passed.');
} finally {
  await Promise.all([a.end(), b.end()]);
}
