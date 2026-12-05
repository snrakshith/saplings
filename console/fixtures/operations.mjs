import { createHash } from 'node:crypto';
import { InMemoryStore } from '@saplings/sdk';
import { createFaultPlan, fixtureTenant } from './faults.mjs';

/** Scoped synthetic metrics, logs and traces for future query adapters. */
export function createObservabilityFixture() {
  const faults = createFaultPlan();
  const rows = [];
  return {
    mode: 'mock',
    faults,
    append(tenant, kind, name, value) {
      fixtureTenant(tenant);
      if (
        !['metric', 'log', 'trace'].includes(kind) ||
        !/^[a-z][a-z0-9.-]{0,80}$/.test(name) ||
        !Number.isFinite(value) ||
        rows.length >= 1000
      )
        throw Error('Invalid fixture observation');
      rows.push({ id: rows.length + 1, tenant, kind, name, value });
    },
    query(tenant, kind, after = 0, limit = 50) {
      fixtureTenant(tenant);
      faults.checkpoint('observability.query', 'before');
      if (
        !['metric', 'log', 'trace'].includes(kind) ||
        !Number.isSafeInteger(after) ||
        after < 0 ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 100
      )
        throw Error('Invalid fixture query');
      const page = rows
        .filter((row) => row.tenant === tenant && row.kind === kind && row.id > after)
        .slice(0, limit + 1);
      const items = page.slice(0, limit).map(({ tenant: _, ...row }) => ({ ...row }));
      return { items, next: page.length > limit ? items.at(-1).id : null };
    },
  };
}

/** Simulate primary unavailability and stale client fencing over a canonical transactional store.
 * Does not simulate PostgreSQL replication, network partitions, or a distributed lease.
 */
export function createStoreFailoverFixture() {
  const store = new InMemoryStore();
  let epoch = 1;
  let available = true;
  function connect() {
    const bound = epoch;
    const guard = () => {
      if (!available || bound !== epoch) throw Error('Fixture primary unavailable or stale epoch');
    };
    return {
      async get(...args) {
        guard();
        return store.get(...args);
      },
      async put(...args) {
        guard();
        return store.put(...args);
      },
      async list(...args) {
        guard();
        return store.list(...args);
      },
      async delete(...args) {
        guard();
        return store.delete(...args);
      },
      async transaction(tenant, work) {
        guard();
        return store.transaction(tenant, async (tx) => {
          guard();
          const result = await work(tx);
          guard();
          return result;
        });
      },
    };
  }
  return {
    mode: 'mock',
    connect,
    fail() {
      available = false;
    },
    promote() {
      epoch++;
      available = true;
      return connect();
    },
  };
}

/** A bounded, credential-free HTTP scenario; no performance or production SLA claim. */
export async function runLocalLoad(fixture, count = 24, concurrency = 4) {
  if (
    !Number.isSafeInteger(count) ||
    count < 1 ||
    count > 100 ||
    !Number.isSafeInteger(concurrency) ||
    concurrency < 1 ||
    concurrency > 8
  )
    throw Error('Invalid fixture load budget');
  const results = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (next < count) {
        const id = next++;
        const valid = id % 2 === 0;
        const response = await fixture.request(
          '/api/session',
          valid ? fixture.credentials.viewer : 'invalid-fixture-token',
        );
        results[id] = { valid, status: response.status };
        await response.arrayBuffer();
      }
    }),
  );
  return { mode: 'mock', count, results };
}

/** Compose existing Console routes without pretending the production wizard is implemented. */
export async function runGoldenPathFixture(fixture) {
  const { admin, editor, operator, viewer } = fixture.credentials;
  async function call(path, token, body, status = 200) {
    const response = await fixture.request(path, token, body);
    if (response.status !== status)
      throw Error('Fixture stage failed: ' + path + ' (' + response.status + ')');
    return response.json();
  }
  const plan = await call('/api/developer-tools', editor, {
    tool: 'create_application',
    arguments: { name: 'fixture-app', profile: 'node' },
  });
  const digest = createHash('sha256').update(JSON.stringify(plan)).digest('hex');
  const base = '/api/projects/fixture-portal';
  const release = await call(
    base + '/software-releases',
    editor,
    {
      name: 'fixture-app',
      owner: 'fixture-team',
      version: '1.0.0',
      profile: 'node',
      expectedDigest: digest,
    },
    201,
  );
  const source = await call(base + '/software-releases/' + release.id + '/source', editor);
  if (
    source.manifest.planSha256 !== digest ||
    createHash('sha256').update(Buffer.from(source.base64, 'base64')).digest('hex') !==
      source.sha256
  )
    throw Error('Fixture source integrity mismatch');
  const repository=await call(base+'/software-releases/'+release.id,editor,{action:'repository-propose',revision:release.revision,commit:'a'.repeat(40)});
  const reviewed=await call(base+'/software-releases/'+release.id,admin,{action:'repository-approve',revision:repository.revision});
  const published = await call(base + '/software-releases/' + release.id, operator, {
    action: 'publish',
    revision: reviewed.revision,
  });
  await call(
    base + '/tenants',
    admin,
    {
      id: 'fixture-app-tenant',
      name: 'Fixture tenant',
      mode: 'new',
      issuerBase: 'https://identity.example.invalid',
    },
    201,
  );
  const tenant = await call(
    base + '/tenants/fixture-app-tenant/environments/development/runtime-tenant',
    operator,
    { action: 'provision', revision: 0 },
  );
  const path = base + '/infrastructure/development/fixture-app/api';
  const proposed = await call(
    path + '/propose',
    editor,
    {
      workload: {
        name: 'api',
        namespace: 'fixture-app',
        environment: 'development',
        image: 'registry.example.invalid/api@sha256:' + source.sha256,
        port: 3000,
        healthPath: '/health',
      },
    },
    201,
  );
  const approved = await call(path + '/approve', operator, { revision: proposed.revision });
  const deployment = await call(path + '/execute', operator, { revision: approved.revision });
  const observed = await call(path, viewer);
  return {
    mode: 'mock',
    release: published,
    tenant,
    deployment,
    observed,
    sourceDigest: source.sha256,
  };
}
