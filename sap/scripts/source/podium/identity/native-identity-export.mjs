// Host-only materialization of a successfully provisioned native configuration pair.
// Existing Starter config loaders accept the resulting JSON documents. No process
// is launched and no public endpoint is created by this command.
import { SQLiteStore } from '@saplings/adapters/database/sqlite';
import { identityProvisioning } from '../../dist/server/identity-provisioning.js';
import { mkdirSync, writeFileSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
const [projectId, tenantId, environment, actor, digest, revisionText, out] = process.argv.slice(2);
const revision = Number(revisionText);
if (
  !projectId ||
  !tenantId ||
  !environment ||
  !actor ||
  !out ||
  !digest ||
  !/^[a-f0-9]{64}$/.test(digest) ||
  !Number.isSafeInteger(revision) ||
  revision < 1 ||
  !process.env.SAPLINGS_CONSOLE_DB ||
  !process.env.SAPLINGS_CONSOLE_IDENTITY_PROVISIONING
)
  throw Error(
    'Explicit DB, bindings, target, actor, digest, revision and new output directory required',
  );
process.umask(0o077);
const database = resolve(process.env.SAPLINGS_CONSOLE_DB) + '.identity-provisioning.sqlite';
if (!statSync(database).isFile()) throw Error('Existing identity database required');
const path = resolve(out);
mkdirSync(path, { mode: 0o700 }); // existing output always denied
const store = new SQLiteStore(database);
try {
  const service = identityProvisioning(
    store,
    JSON.parse(process.env.SAPLINGS_CONSOLE_IDENTITY_PROVISIONING),
    (name) => process.env[name],
  );
  const pair = await service.pinNativeRuntime(
    { projectId, tenantId, environment },
    actor,
    digest,
    revision,
  );
  const files = [
    ['kingsman.json', pair.kingsman],
    ['harbor.json', pair.harbor],
  ].map(([name, value]) => {
    const raw = JSON.stringify(value, null, 2) + '\n';
    writeFileSync(join(path, name), raw, { flag: 'wx', mode: 0o600 });
    return { name, sha256: createHash('sha256').update(raw).digest('hex') };
  });
  // Written last. An incomplete directory is never an accepted artifact.
  writeFileSync(
    join(path, 'manifest.json'),
    JSON.stringify(
      {
        schema: 'native-identity-runtime-v1',
        target: { projectId, tenantId, environment },
        digest,
        revision,
        files,
      },
      null,
      2,
    ) + '\n',
    { flag: 'wx', mode: 0o600 },
  );
  console.log('Native runtime configuration materialized and pinned; no service was activated.');
} finally {
  await store.close();
}
