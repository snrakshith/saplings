import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deploymentDispatchJournal } from '../src/server/infrastructure/infrastructure-dispatch.ts';
const key = 'target',
  op = 'operation',
  digest = 'a'.repeat(64),
  check = () => {};
test('independent connections reject duplicate in-flight dispatch and replay completed result', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dispatch-')),
    file = join(dir, 'db.sqlite'),
    a = new DatabaseSync(file),
    b = new DatabaseSync(file);
  try {
    const first = deploymentDispatchJournal(a),
      second = deploymentDispatchJournal(b);
    let release,
      count = 0;
    const gate = new Promise((r) => (release = r));
    const pending = first.dispatch(key, op, digest, check, async () => {
      count++;
      await gate;
    });
    try {
      await assert.rejects(
        second.dispatch(key, op, digest, check, async () => {
          count++;
        }),
        /uncertain/,
      );
    } finally {
      release();
    }
    await pending;
    await second.dispatch(key, op, digest, check, async () => {
      count++;
    });
    assert.equal(count, 1);
    await assert.rejects(
      second.dispatch(key, op, 'b'.repeat(64), check, async () => {}),
      /identity conflict/,
    );
  } finally {
    a.close();
    b.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test('unknown and interrupted claims are never redispatched', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    let count = 0;
    const journal = deploymentDispatchJournal(db);
    await assert.rejects(
      journal.dispatch(key, op, digest, check, async () => {
        count++;
        throw Error('timeout');
      }),
      /timeout/,
    );
    const recreated = deploymentDispatchJournal(db);
    await assert.rejects(
      recreated.dispatch(key, op, digest, check, async () => {
        count++;
      }),
      /uncertain/,
    );
    db.prepare("INSERT INTO infrastructure_dispatches VALUES(?,?,?,'claimed')").run(
      key,
      'crashed',
      digest,
    );
    await assert.rejects(
      recreated.dispatch(key, 'crashed', digest, check, async () => {
        count++;
      }),
      /uncertain/,
    );
    assert.equal(count, 1);
  } finally {
    db.close();
  }
});
test('current-claim guard denies without persisting or executing a dispatch', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const journal = deploymentDispatchJournal(db);
    let count = 0;
    await assert.rejects(
      journal.dispatch(
        key,
        op,
        digest,
        () => {
          throw Error('stale');
        },
        async () => {
          count++;
        },
      ),
      /stale/,
    );
    assert.equal(
      Number(db.prepare('SELECT count(*) AS n FROM infrastructure_dispatches').get().n),
      0,
    );
    await journal.dispatch(key, op, digest, check, async () => {
      count++;
    });
    assert.equal(count, 1);
  } finally {
    db.close();
  }
});
