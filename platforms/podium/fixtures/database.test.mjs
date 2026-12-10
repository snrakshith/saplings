import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createDatabaseFixture } from './database.mjs';

test('local SQLite backup preserves committed records and encrypted session scope', async () => {
  const fixture = await createDatabaseFixture();
  try {
    fixture.primary.addProject({ id: 'fixture-portal', name: 'Fixture portal' });
    const scope = 'http://127.0.0.1:4178';
    const session = { token: 'fixture-only-token', expires: 1000 };
    fixture.primary.browserState(fixture.key, scope).put('session', 'fixture-id', session, 100);
    const { restored, digest } = await fixture.snapshot();
    assert.match(digest, /^[a-f0-9]{64}$/);
    assert.equal(restored.project('fixture-portal').name, 'Fixture portal');
    assert.deepEqual(
      restored.browserState(fixture.key, scope).get('session', 'fixture-id', 100),
      session,
    );
    assert.equal(
      restored.browserState(fixture.key, scope).get('session', 'fixture-id', 1001),
      undefined,
    );
    fixture.primary.addProject({ id: 'fixture-later', name: 'After backup' });
    assert.throws(() => restored.project('fixture-later'));
  } finally {
    fixture.close();
  }
});
