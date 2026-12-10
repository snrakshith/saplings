import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createDriftMonitor } from '../packages/infra/dist/node.js';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';

const target = { project: 'portal', environment: 'staging', namespace: 'app', name: 'api' };

test('drift monitor coalesces observations and persists latest evidence without raw resources', async () => {
  const store = new ConsoleStore(':memory:');
  let inspections = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const monitor = createDriftMonitor({
    controller: {
      async inspect() {
        inspections++;
        await gate;
        return { record: { revision: 3, status: 'deployed' }, drifted: true };
      },
    },
    actor: { id: 'monitor' },
    targets: [target],
    intervalMs: 60_000,
    record: (observation, observedAt) => store.drift.record(observation, observedAt),
  });
  try {
    const a = monitor.runOnce();
    const b = monitor.runOnce();
    release();
    await Promise.all([a, b]);
    assert.equal(inspections, 1);
    const latest = store.drift.latest(target);
    assert.equal(latest.observation.status, 'drifted');
    assert.equal(latest.observation.revision, 3);
    assert.equal(store.drift.latest({ ...target, project: 'other' }), undefined);
    await monitor.runOnce();
    assert.equal(inspections, 2);
  } finally {
    await monitor.stop();
    store.close();
  }
});
