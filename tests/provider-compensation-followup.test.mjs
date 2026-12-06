import assert from 'node:assert/strict';
import { test } from 'vitest';
import { ProviderWorkflow } from '../packages/sdk/src/workflows/provider-workflow.ts';
test('failed identity/config workflow compensates in reverse order with stable operation keys', async () => {
  const records = new Map(),
    store = {
      async get(t, c, id) {
        const r = records.get(JSON.stringify([t, c, id]));
        return r && structuredClone(r);
      },
      async put(t, c, row) {
        records.set(JSON.stringify([t, c, row.id]), structuredClone(row));
      },
      async transaction(_t, fn) {
        return fn(store);
      },
    };
  const calls = [],
    operations = {
      async submit(_ctx, kind, key, input) {
        calls.push({ kind, key, input });
        return {
          id: key,
          state: kind === 'config' ? 'failed' : kind === 'undo-config' ? 'unknown' : 'succeeded',
        };
      },
      async reconcile(_ctx, id) {
        calls.push({ reconcile: id });
        return { id, state: 'succeeded' };
      },
    };
  const step = (kind) => ({
    kind,
    input: () => ({}),
    compensation: {
      kind: 'undo-' + kind,
      input: (_ctx, _params, originalOperationId) => ({ originalOperationId }),
    },
  });
  const definitions = { provision: { revision: 'v1', steps: [step('identity'), step('config')] } };
  const ctx = { tenantId: 'tenant', actorId: 'operator' };
  let allowed = false;
  const workflows = () =>
    new ProviderWorkflow(
      store,
      operations,
      definitions,
      async () => {},
      async () => {
        if (!allowed) throw Error('compensation denied');
      },
    );
  const { id } = await workflows().start(ctx, 'provision', 'request', {});
  await assert.rejects(workflows().compensate(ctx, id), /denied/);
  await workflows().advance(ctx, id);
  assert.equal((await workflows().advance(ctx, id)).state, 'failed');
  allowed = true;
  await assert.rejects(workflows().compensate({ ...ctx, tenantId: 'foreign' }, id), /not found/i);
  assert.equal((await workflows().compensate(ctx, id)).compensation.state, 'running');
  assert.equal((await workflows().compensate(ctx, id)).compensation.step, 0);
  assert.equal((await workflows().compensate(ctx, id)).compensation.state, 'succeeded');
  const count = calls.length;
  await workflows().compensate(ctx, id);
  assert.equal(calls.length, count);
  assert.deepEqual(
    calls.map((c) => c.kind ?? 'reconcile'),
    ['identity', 'config', 'undo-config', 'reconcile', 'undo-identity'],
  );
  assert.equal(calls[2].input.originalOperationId, id + ':1');
  assert.equal(calls[4].input.originalOperationId, id + ':0');
});
