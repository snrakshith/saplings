// Disposable database only. Resolve pg from the existing Starter workspace, no new dependency.
import pg from 'pg';
import { runConfigMigrationContract } from '../../../../console/test/postgres-config-migration-contract.mjs';
import { runBatch18PostgresContract } from '../../../../console/test/postgres-batch18-contract.mjs';
import { runInfrastructureDispatchContract } from '../../../../console/test/postgres-infrastructure-dispatch-contract.mjs';
import { runManagedGrantContract } from '../../../../console/test/postgres-managed-grants-contract.mjs';
import { runReleaseRepositoryContract } from '../../../../console/test/postgres-release-repository-contract.mjs';
import { runHostCoordinationContract } from '../../../../console/test/postgres-host-coordination-contract.mjs';
import { runAuditRepositoryContract } from '../../../../console/test/postgres-audit-repository-contract.mjs';
import { runAuditMigrationContract } from '../../../../console/test/postgres-audit-migration-contract.mjs';
const raw = process.env.SAPLINGS_CONSOLE_TEST_DATABASE_URL;
if (process.env.SAPLINGS_CONSOLE_POSTGRES_TEST !== '1' || !raw)
  throw Error('Explicit disposable PostgreSQL acceptance opt-in required.');
const url = new URL(raw);
if (
  !['postgres:', 'postgresql:'].includes(url.protocol) ||
  !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
  !/^\/saplings_console_test_[a-z0-9_]{1,40}$/.test(url.pathname) ||
  url.search ||
  url.hash
)
  throw Error(
    'Use a dedicated local saplings_console_test_* database without connection overrides.',
  );
const settings = {
  connectionString: raw,
  connectionTimeoutMillis: 3000,
  statement_timeout: 10000,
  max: 4,
};
const a = new pg.Pool(settings),
  b = new pg.Pool(settings);
try {
  const mode = process.argv[2] ?? 'session';
  if (mode === 'session') await runBatch18PostgresContract(a, b);
  else if (mode === 'config') {
    // Never modify a nonempty configuration target, including during negative tests.
    await runConfigMigrationContract(a);
  } else if (mode === 'dispatch') await runInfrastructureDispatchContract(a, b);
  else if (mode === 'grants') await runManagedGrantContract(a, b);
  else if (mode === 'releases') await runReleaseRepositoryContract(a, b);
  else if (mode === 'coordination') await runHostCoordinationContract(a, b);
  else if (mode === 'audit') await runAuditRepositoryContract(a, b);
  else if (mode === 'audit-migration') await runAuditMigrationContract(a, b);
  else
    throw Error(
      'Choose session, config, dispatch, grants, releases, coordination, audit or audit-migration acceptance.',
    );
  console.log('Console PostgreSQL acceptance contract passed: ' + mode);
} finally {
  await Promise.allSettled([a.end(), b.end()]);
}
