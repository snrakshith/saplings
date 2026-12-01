import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

/** Execute the same independent behavioral suite against real Store implementations. */
export async function exerciseStoreContract(open) {
  const tenant = 'contract-' + randomUUID();
  const other = tenant + '-other';
  let pair = await open();
  try {
    const { store, replica } = pair;
    await store.health();
    await store.put(tenant, 'records', { id: 'a', value: 1 });
    await store.put(tenant, 'records', { id: 'b', value: 2 });
    assert.equal(await replica.get(other, 'records', 'a'), undefined);
    assert.deepEqual(await replica.get(tenant, 'records', 'a'), { id: 'a', value: 1 });
    const page = await store.page(tenant, 'records', 1);
    assert.equal(page.next, 'a');
    assert.deepEqual((await replica.page(tenant, 'records', 1, page.next)).items, [
      { id: 'b', value: 2 },
    ]);
    let escaped;
    await assert.rejects(
      store.transaction(tenant, async (tx) => {
        escaped = tx;
        await tx.put(tenant, 'records', { id: 'rollback' });
        await tx.get(other, 'records', 'a');
      }),
      /tenant/i,
    );
    await assert.rejects(escaped.get(tenant, 'records', 'a'));
    assert.equal(await replica.get(tenant, 'records', 'rollback'), undefined);
    await store.put(tenant, 'audit', { id: 'event', value: 1 });
    await assert.rejects(replica.put(tenant, 'audit', { id: 'event', value: 2 }));
    await assert.rejects(replica.delete(tenant, 'audit', 'event'));
    await store.put(tenant, 'counters', { id: 'counter', value: 0 });
    const results = await Promise.allSettled(
      [store, replica, store, replica].map((client) =>
        client.transaction(tenant, async (tx) => {
          const row = await tx.get(tenant, 'counters', 'counter');
          await tx.put(tenant, 'counters', { ...row, value: row.value + 1 });
        }),
      ),
    );
    const committed = results.filter((result) => result.status === 'fulfilled').length;
    assert.ok(committed > 0, 'At least one concurrent mutation must commit');
    assert.equal((await store.get(tenant, 'counters', 'counter')).value, committed);
    assert.equal(await store.delete(tenant, 'records', 'b'), true);
    assert.equal(await store.delete(tenant, 'records', 'b'), false);
    await pair.close();
    pair = undefined;
    pair = await open();
    assert.deepEqual(await pair.store.get(tenant, 'records', 'a'), { id: 'a', value: 1 });
    assert.equal(await pair.replica.get(tenant, 'records', 'b'), undefined);
  } finally {
    await pair?.close();
  }
}
