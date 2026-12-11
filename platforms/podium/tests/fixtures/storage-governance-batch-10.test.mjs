import { createGovernedStorage } from '../../../../packages/sdk/dist/storage/governed.js';
import { test } from 'vitest';
import assert from 'node:assert/strict';

function fixture() {
  const data = new Map(),
    tails = new Map();
  const key = (t, c, i) => JSON.stringify([t, c, i]);
  const store = {
    async transaction(t, work) {
      const prev = tails.get(t) ?? Promise.resolve();
      let release;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      tails.set(
        t,
        prev.then(() => gate),
      );
      await prev;
      const stage = new Map([...data].filter(([k]) => JSON.parse(k)[0] === t));
      const s = {
        async get(tenant, c, i) {
          if (tenant !== t) throw Error('scope');
          const v = stage.get(key(tenant, c, i));
          return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
        },
        async put(tenant, c, row) {
          if (tenant !== t) throw Error('scope');
          stage.set(key(tenant, c, row.id), JSON.parse(JSON.stringify(row)));
        },
        async delete(tenant, c, i) {
          if (tenant !== t) throw Error('scope');
          return stage.delete(key(tenant, c, i));
        },
      };
      try {
        const result = await work(s);
        for (const k of data.keys()) if (JSON.parse(k)[0] === t) data.delete(k);
        for (const [k, v] of stage) data.set(k, v);
        return result;
      } finally {
        release();
      }
    },
  };
  const records = new Map(),
    reservations = new Map(),
    outcomes = new Map();
  let now = 1000,
    sequence = 0,
    deleteCalls = 0;
  const faults = { sign: false, head: false, deleteBefore: false, deleteAfter: false, deny: false };
  const obj = (ctx, k) => key(ctx.tenantId, 'provider', k);
  const op = (ctx, i) => key(ctx.tenantId, 'operation', i);
  const provider = {
    async head(ctx, k) {
      if (faults.head) throw Error('timeout');
      return records.get(obj(ctx, k));
    },
    async issueUpload(ctx, row) {
      if (faults.sign) throw Error('timeout');
      reservations.set(op(ctx, row.id), row);
      return {
        url: 'https://fixture.invalid/upload/' + row.id,
        expiresAt: row.expiresAt,
        headers: { 'content-type': row.contentType, 'content-length': String(row.bytes) },
      };
    },
    async inspectUpload(ctx, row) {
      const r = records.get(obj(ctx, row.key));
      if (r?.requestId === row.id)
        return {
          status: 'complete',
          version: r.version,
          bytes: r.bytes,
          contentType: r.contentType,
        };
      if (now >= row.expiresAt) return { status: 'failed' };
      return { status: 'pending' };
    },
    async issueDownload(ctx, k, v, expiresAt) {
      return { url: 'https://fixture.invalid/download/' + v, expiresAt };
    },
    async deleteIfVersion(ctx, k, v, i) {
      deleteCalls++;
      const r = records.get(obj(ctx, k));
      if (faults.deleteBefore || !r || r.version !== v || r.legalHold || r.retainedUntil > now) {
        outcomes.set(op(ctx, i), 'not-deleted');
        throw Error('delete denied');
      }
      records.delete(obj(ctx, k));
      outcomes.set(op(ctx, i), 'deleted');
      if (faults.deleteAfter) throw Error('timeout after delete');
    },
    async inspectDeletion(ctx, k, v, i) {
      return outcomes.get(op(ctx, i)) ?? 'pending';
    },
  };
  const deps = {
    store,
    provider,
    authorize: async (ctx, permission, k) => {
      if (faults.deny || !ctx.permissions.includes(permission)) throw Error('denied');
    },
    quota: async (ctx, domain) => ({ bytes: domain === 'all' ? 10 : 6, count: 2 }),
    clock: () => now,
    id: () => `delete-${++sequence}`,
    audit: async () => {},
  };
  const author = {
    tenantId: 'alpha',
    actorId: 'author',
    permissions: [
      'storage:write',
      'storage:read',
      'storage:usage',
      'storage:delete:propose',
      'storage:delete:approve',
      'storage:delete:execute',
    ],
  };
  const reviewer = { ...author, actorId: 'reviewer' };
  const input = (requestId, k, bytes = 5) => ({
    requestId,
    key: k,
    bytes,
    contentType: 'text/plain',
  });
  const complete = (ctx, row) => {
    const r = reservations.get(op(ctx, row.requestId));
    if (!r || now >= r.expiresAt) throw Error('invalid authorization');
    records.set(obj(ctx, r.key), {
      version: 'v-' + row.requestId,
      bytes: r.bytes,
      contentType: r.contentType,
      requestId: r.id,
      legalHold: false,
      retainedUntil: 0,
    });
  };
  const hold = async (ctx, active) =>
    store.transaction(ctx.tenantId, (s) =>
      s.put(ctx.tenantId, 'legal-holds', { id: 'current', active }),
    );
  return {
    deps,
    author,
    reviewer,
    input,
    complete,
    hold,
    faults,
    records,
    obj,
    advance: (ms) => {
      now += ms;
    },
    deleteCalls: () => deleteCalls,
  };
}

async function acceptance(createGovernedStorage, fixture) {
  const tests = [];
  const equal = (a, b) => {
    if (JSON.stringify(a) !== JSON.stringify(b))
      throw Error('Expected ' + JSON.stringify(b) + ' got ' + JSON.stringify(a));
  };
  const reject = async (p, match) => {
    let caught;
    try {
      await p;
    } catch (e) {
      caught = e;
    }
    if (!caught || !match.test(String(caught)))
      throw Error('Expected rejection ' + match + ' got ' + caught);
  };
  const test = async (name, fn) => {
    try {
      await fn();
      tests.push({ name, pass: true });
    } catch (e) {
      tests.push({ name, pass: false, error: String(e) });
    }
  };
  const setup = () => {
    const f = fixture();
    return { ...f, service: createGovernedStorage(f.deps) };
  };
  const ready = async (f) => {
    const u = f.input('one', 'documents/a');
    await f.service.requestUpload(f.author, u);
    f.complete(f.author, u);
    await f.service.recoverUpload(f.author, u.requestId);
    return { key: u.key, version: 'v-one' };
  };
  const approved = async (f) => {
    const object = await ready(f);
    const p = await f.service.proposeDelete(f.author, { ...object, reason: 'obsolete' });
    await f.service.approveDelete(f.reviewer, p.id);
    return { ...object, id: p.id };
  };
  await test('invalid key, type, size and unauthorized request', async () => {
    const f = setup();
    await reject(f.service.requestUpload(f.author, f.input('bad', 'documents/../a')), /Invalid/);
    await reject(
      f.service.requestUpload(f.author, {
        ...f.input('bad', 'documents/a'),
        contentType: 'text/html',
      }),
      /Invalid/,
    );
    await reject(f.service.requestUpload(f.author, f.input('bad', 'documents/a', 0)), /Invalid/);
    f.faults.deny = true;
    await reject(f.service.requestUpload(f.author, f.input('bad', 'documents/a')), /denied/);
  });
  await test('concurrent tenant and domain quota, rollback and duplicate key', async () => {
    const f = setup();
    const results = await Promise.allSettled([
      f.service.requestUpload(f.author, f.input('one', 'documents/a', 6)),
      f.service.requestUpload(f.author, f.input('two', 'documents/b', 6)),
      f.service.requestUpload(f.author, f.input('three', 'reports/a', 6)),
    ]);
    equal(results.filter((x) => x.status === 'fulfilled').length, 1);
    const all = await f.service.usage(f.author);
    equal([all.reservedBytes, all.reservedCount], [6, 1]);
    const accepted = results.findIndex((x) => x.status === 'fulfilled');
    const k = ['documents/a', 'documents/b', 'reports/a'][accepted];
    await reject(f.service.requestUpload(f.author, f.input('duplicate', k, 1)), /exists/);
  });
  await test('sign timeout keeps quota; terminal failure releases once', async () => {
    const f = setup();
    f.faults.sign = true;
    await reject(f.service.requestUpload(f.author, f.input('one', 'documents/a')), /timeout/);
    equal((await f.service.usage(f.author)).reservedBytes, 5);
    equal((await f.service.recoverUpload(f.author, 'one')).status, 'reserved');
    f.advance(300001);
    equal((await f.service.recoverUpload(f.author, 'one')).status, 'failed');
    equal((await f.service.recoverUpload(f.author, 'one')).status, 'failed');
    equal((await f.service.usage(f.author)).reservedBytes, 0);
  });
  await test('settlement, exact accounting, versioned download and metadata', async () => {
    const f = setup();
    const o = await ready(f);
    equal((await f.service.recoverUpload(f.author, 'one')).status, 'complete');
    const a = await f.service.usage(f.author, 'documents');
    equal([a.bytes, a.count, a.reservedBytes], [5, 1, 0]);
    const d = await f.service.download(f.author, o.key, o.version);
    equal(d.expiresAt, 61000);
    await reject(
      f.service.download({ ...f.author, tenantId: 'beta' }, o.key, o.version),
      /not available/,
    );
    const m = await f.service.editMetadata(f.author, {
      ...o,
      revision: 1,
      metadata: { title: 'new' },
    });
    equal([m.revision, m.metadata.title], [2, 'new']);
    await reject(
      f.service.editMetadata(f.author, { ...o, revision: 1, metadata: { title: 'stale' } }),
      /changed/,
    );
    await reject(
      f.service.editMetadata(f.author, { ...o, revision: 2, metadata: { secret: 'no' } }),
      /Invalid/,
    );
  });
  await test('independent approval and hold at proposal, approval, execution', async () => {
    const f = setup();
    const o = await ready(f);
    await f.hold(f.author, true);
    await reject(f.service.proposeDelete(f.author, { ...o, reason: 'obsolete' }), /hold/);
    await f.hold(f.author, false);
    const p = await f.service.proposeDelete(f.author, { ...o, reason: 'obsolete' });
    await reject(f.service.approveDelete(f.author, p.id), /Independent/);
    await f.hold(f.author, true);
    await reject(f.service.approveDelete(f.reviewer, p.id), /hold/);
    await f.hold(f.author, false);
    await f.service.approveDelete(f.reviewer, p.id);
    await f.hold(f.author, true);
    await reject(f.service.executeDelete(f.reviewer, p.id), /hold/);
    equal(f.deleteCalls(), 0);
  });
  await test('provider legal hold, retention and changed or missing version', async () => {
    for (const mutation of ['hold', 'retention', 'version', 'missing']) {
      const f = setup();
      const p = await approved(f);
      const k = f.obj(f.author, p.key);
      const r = f.records.get(k);
      if (mutation === 'hold') r.legalHold = true;
      if (mutation === 'retention') r.retainedUntil = 5000;
      if (mutation === 'version') r.version = 'other';
      if (mutation === 'missing') f.records.delete(k);
      await reject(f.service.executeDelete(f.reviewer, p.id), /hold|retention|changed|missing/);
      equal(f.deleteCalls(), 0);
    }
  });
  await test('successful deletion reconciles once and quota is restored', async () => {
    const f = setup();
    const p = await approved(f);
    const r = await Promise.allSettled([
      f.service.executeDelete(f.reviewer, p.id),
      f.service.executeDelete(f.reviewer, p.id),
    ]);
    equal(r.filter((x) => x.status === 'fulfilled').length, 1);
    equal(f.deleteCalls(), 1);
    equal((await f.service.reconcileDelete(f.reviewer, p.id)).status, 'complete');
    equal((await f.service.reconcileDelete(f.reviewer, p.id)).status, 'complete');
    equal((await f.service.usage(f.author)).bytes, 0);
  });
  await test('timeout after deletion reconciles without redispatch; before deletion preserves usage', async () => {
    for (const mode of ['deleteBefore', 'deleteAfter']) {
      const f = setup();
      const p = await approved(f);
      f.faults[mode] = true;
      await reject(f.service.executeDelete(f.reviewer, p.id), /timeout|denied/);
      await reject(f.service.executeDelete(f.reviewer, p.id), /Approved/);
      equal(
        (await f.service.reconcileDelete(f.reviewer, p.id)).status,
        mode === 'deleteAfter' ? 'complete' : 'failed',
      );
      equal((await f.service.usage(f.author)).bytes, mode === 'deleteAfter' ? 0 : 5);
      equal(f.deleteCalls(), 1);
    }
  });
  await test('provider head timeout rolls back reservation and deletion is not called', async () => {
    const f = setup();
    f.faults.head = true;
    await reject(f.service.requestUpload(f.author, f.input('one', 'documents/a')), /timeout/);
    equal((await f.service.usage(f.author)).reservedBytes, 0);
    equal(f.deleteCalls(), 0);
  });
  await test('domain cap rolls back tenant aggregate and object-count cap is independent', async () => {
    const f = setup();
    await f.service.requestUpload(f.author, f.input('one', 'documents/a', 5));
    await reject(f.service.requestUpload(f.author, f.input('two', 'documents/b', 2)), /quota/);
    equal((await f.service.usage(f.author)).reservedBytes, 5);
    await f.service.requestUpload(f.author, f.input('three', 'reports/a', 1));
    await reject(f.service.requestUpload(f.author, f.input('four', 'exports/a', 1)), /quota/);
    equal((await f.service.usage(f.author)).reservedCount, 2);
  });
  await test('hold acquired after durable delete claim prevents provider dispatch', async () => {
    const f = fixture();
    f.deps.audit = async (ctx, action, resource, s) => {
      if (action === 'storage.delete.claimed')
        await s.put(ctx.tenantId, 'legal-holds', { id: 'current', active: true });
    };
    const service = createGovernedStorage(f.deps);
    const state = { ...f, service };
    const p = await approved(state);
    await reject(service.executeDelete(f.reviewer, p.id), /hold/);
    equal(f.deleteCalls(), 0);
    equal((await service.usage(f.author)).bytes, 5);
    equal((await service.reconcileDelete(f.reviewer, p.id)).status, 'failed');
  });
  await test('exact deletion review digest and cross-tenant denial', async () => {
    const f = setup();
    const o = await ready(f);
    const p = await f.service.proposeDelete(f.author, { ...o, reason: 'reviewed cleanup' });
    const review = await f.service.reviewDelete(f.reviewer, p.id);
    equal([review.key, review.version, review.reason], [o.key, o.version, 'reviewed cleanup']);
    await reject(f.service.reviewDelete({ ...f.reviewer, tenantId: 'beta' }, p.id), /not found/);
    await reject(f.service.approveDelete(f.reviewer, p.id, '0'.repeat(64)), /review changed/);
    await reject(f.service.approveDelete(f.author, p.id, review.reviewDigest), /Independent/);
    equal(
      (await f.service.approveDelete(f.reviewer, p.id, review.reviewDigest)).status,
      'approved',
    );
  });
  await test('policy fence denies stale service before reservation and recovery', async () => {
    const f = fixture();
    let stale = false;
    f.deps.assertPolicy = async () => {
      if (stale) throw Error('policy changed');
    };
    const service = createGovernedStorage(f.deps);
    await service.requestUpload(f.author, f.input('one', 'documents/a'));
    stale = true;
    await reject(service.requestUpload(f.author, f.input('two', 'reports/b')), /policy changed/);
    await reject(service.recoverUpload(f.author, 'one'), /policy changed/);
    stale = false;
    equal((await service.usage(f.author)).reservedBytes, 5);
  });
  await test('invalid aggregate ledger never authorizes additional capacity', async () => {
    const f = setup();
    await f.deps.store.transaction(f.author.tenantId, (s) =>
      s.put(f.author.tenantId, 'storage-governed-usage', {
        id: 'all',
        bytes: Number.MAX_SAFE_INTEGER,
        count: 0,
        reservedBytes: 1,
        reservedCount: 0,
      }),
    );
    await reject(f.service.usage(f.author), /Invalid usage ledger/);
    await reject(
      f.service.requestUpload(f.author, f.input('one', 'documents/a')),
      /Invalid usage ledger/,
    );
  });
  await test('expiry after durable claim prevents dispatch and settles failed without releasing quota', async () => {
    const f = fixture();
    f.deps.audit = async (_ctx, action) => {
      if (action === 'storage.delete.claimed') f.advance(86400001);
    };
    const service = createGovernedStorage(f.deps);
    const state = { ...f, service };
    const p = await approved(state);
    await reject(service.executeDelete(f.reviewer, p.id), /expired/);
    equal(f.deleteCalls(), 0);
    equal((await service.reconcileDelete(f.reviewer, p.id)).status, 'failed');
    equal((await service.usage(f.author)).bytes, 5);
  });
  return tests;
}

for (const result of await acceptance(createGovernedStorage, fixture)) {
  test(result.name, () => assert.equal(result.pass, true, result.error));
}
