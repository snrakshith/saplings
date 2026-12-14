import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sharedIngress } from '../../src/server/shared-ingress.ts';

test('two independent connections share one bounded budget and recover at rollover', () => {
  const root = mkdtempSync(join(tmpdir(), 'console-ingress-'));
  const a = new DatabaseSync(join(root, 'shared.db'));
  const b = new DatabaseSync(join(root, 'shared.db'));
  try {
    let now = 60001;
    const first = sharedIngress(a, () => now);
    const second = sharedIngress(b, () => now);
    assert.equal(first(3).allowed, true);
    assert.equal(second(3).allowed, true);
    assert.equal(first(3).allowed, true);
    for (let i = 0; i < 10000; i++) assert.equal(second(3).allowed, false);
    assert.equal(a.prepare('SELECT count(*) AS n FROM console_ingress_budget').get().n, 1);
    assert.equal(a.prepare('SELECT used FROM console_ingress_budget').get().used, 3);
    now = 120000;
    assert.equal(second(3).allowed, true);
    assert.equal(first(3).allowed, true);
    now = 60000;
    assert.equal(first(3).allowed, true);
    assert.equal(second(3).allowed, false);
    assert.throws(() => first(0));
  } finally {
    b.close();
    a.close();
    rmSync(root, { recursive: true, force: true });
  }
});
