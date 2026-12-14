import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { admitAdapterInvocation } from '../src/server/adapter-admission.ts';
const first = { revision: 1, digest: 'a'.repeat(64) },
  second = { revision: 2, digest: 'b'.repeat(64) };
const fixture = () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE active(revision INTEGER,digest TEXT);');
  db.prepare('INSERT INTO active VALUES(?,?)').run(first.revision, first.digest);
  const current = () => {
    const r = db.prepare('SELECT revision,digest FROM active').get();
    if (!r) throw Error('Adapter revoked');
    return r;
  };
  const activate = (r) => {
    db.exec('DELETE FROM active');
    if (r) db.prepare('INSERT INTO active VALUES(?,?)').run(r.revision, r.digest);
  };
  let effects = 0;
  const run = (patch) =>
    admitAdapterInvocation({
      expected: first,
      current,
      resolve: async () => true,
      dispatch: async () => {
        effects++;
        return 'sent';
      },
      denied: () => 'denied',
      signal: new AbortController().signal,
      conflict: () => Error('Adapter revision changed'),
      ...patch,
    });
  return { db, activate, run, effects: () => effects };
};
test('active revision is checked both before and after asynchronous binding resolution', async () => {
  const f = fixture();
  try {
    assert.equal(await f.run({}), 'sent');
    await assert.rejects(
      f.run({
        resolve: async () => {
          f.activate(null);
          return true;
        },
      }),
      /revoked/,
    );
    await assert.rejects(
      f.run({ resolve: async () => assert.fail('revoked consumer resolved') }),
      /revoked/,
    );
    f.activate(first);
    await assert.rejects(
      f.run({
        resolve: async () => {
          f.activate(second);
          return true;
        },
      }),
      /revision changed/,
    );
    assert.equal(f.effects(), 1);
  } finally {
    f.db.close();
  }
});
test('wrong digest, denied binding and cancellation never dispatch', async () => {
  const f = fixture();
  try {
    await assert.rejects(
      f.run({ expected: { ...first, digest: 'c'.repeat(64) } }),
      /revision changed/,
    );
    assert.equal(await f.run({ resolve: async () => false }), 'denied');
    const controller = new AbortController();
    await assert.rejects(
      f.run({
        signal: controller.signal,
        resolve: async () => {
          controller.abort();
          return true;
        },
      }),
      /abort/i,
    );
    assert.equal(f.effects(), 0);
  } finally {
    f.db.close();
  }
});
