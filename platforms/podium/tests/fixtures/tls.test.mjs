import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'vitest';
import { createConsoleApp } from '../../src/server/app.ts';
import { ConsoleStore } from '../../src/server/store.ts';
import { startTlsFixture } from './tls.mjs';

test('console HTTPS fixture requires certificate trust and preserves authorization', async () => {
  const store = new ConsoleStore(':memory:');
  const token = randomBytes(32).toString('base64url');
  let fixture;
  try {
    fixture = await startTlsFixture(createConsoleApp({ store, token, serviceTargets: [] }));
    await assert.rejects(fixture.get('/api/session', {}, false));
    assert.equal((await fixture.get('/api/session')).status, 401);
    const session = await fixture.get('/api/session', { authorization: 'Bearer ' + token });
    assert.equal(session.status, 200);
    assert.equal(JSON.parse(session.body).role, 'admin');
    assert.equal(session.headers['cache-control'], 'no-store');
    assert.equal(session.headers['x-content-type-options'], 'nosniff');
    assert.equal(
      (
        await fixture.get('/api/session', {
          host: 'foreign.example.invalid',
          authorization: 'Bearer ' + token,
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fixture.get('/api/session', {
          'x-forwarded-host': '127.0.0.1',
          authorization: 'Bearer invalid-fixture-token',
        })
      ).status,
      401,
    );
  } finally {
    try {
      await fixture?.close();
    } finally {
      store.close();
    }
  }
});
