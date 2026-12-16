import { test } from 'vitest';
import assert from 'node:assert/strict';
import { platformRealmStore } from '../packages/sdk/src/kingsman/platform-realm-store.ts';
import { InMemoryStore } from '../packages/sdk/src/runtime/store.ts';

test('existing SDK record store is reused with strict realm scope and append-only audit', async () => {
  const backend = new InMemoryStore();
  const store = platformRealmStore(backend, 'platform');
  await backend.put('customer', 'users', { id: 'u', email: 'foreign@example.test' });
  await store.put('platform', 'users', { id: 'u', email: 'native@example.test' });
  await assert.rejects(store.get('customer', 'users', 'u'), /Cross-realm/);
  await assert.rejects(
    store.transaction('customer', async () => {}),
    /Cross-realm/,
  );
  for (const collection of ['organization-admin-audit', 'runtime-admin-audit']) {
    await store.put('platform', collection, { id: 'event', action: 'initial' });
    await assert.rejects(
      store.put('platform', collection, { id: 'event', action: 'changed' }),
      /append-only/,
    );
    await assert.rejects(store.delete('platform', collection, 'event'), /append-only/);
    assert.equal((await store.get('platform', collection, 'event')).action, 'initial');
  }
  let escaped;
  await assert.rejects(
    store.transaction('platform', async (tx) => {
      escaped = tx;
      await tx.put('platform', 'users', { id: 'rollback' });
      await tx.transaction('platform', async (nested) => {
        await nested.put('platform', 'organization-admin-audit', { id: 'rollback-event' });
      });
      throw Error('rollback');
    }),
    /rollback/,
  );
  assert.equal(await store.get('platform', 'users', 'rollback'), undefined);
  assert.equal(
    await store.get('platform', 'organization-admin-audit', 'rollback-event'),
    undefined,
  );
  await assert.rejects(escaped.get('platform', 'users', 'u'), /closed/);
  assert.equal((await backend.get('customer', 'users', 'u')).email, 'foreign@example.test');
});
