import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { InMemoryStore, TransactionalLeaseService } from '@saplings/sdk';

test('lease fencing rejects stale owners, isolates tenants and rolls back expired work', async () => {
  vi.useFakeTimers();
  try {
    const store = new InMemoryStore();
    const service = new TransactionalLeaseService(store);
    const a = { tenantId: 'north', actorId: 'worker-a' };
    const b = { ...a, actorId: 'worker-b' };
    const other = { ...a, tenantId: 'south' };
    const first = await service.acquire(a, 'job', 100);
    assert.equal(first.fence, 1);
    assert.equal(await service.acquire(b, 'job', 100), undefined);
    assert.equal((await service.acquire(other, 'job', 100)).fence, 1);
    assert.equal(await service.release(b, 'job', first), false);
    vi.advanceTimersByTime(100);
    const second = await service.acquire(b, 'job', 100);
    assert.equal(second.fence, 2);
    assert.equal(await service.release(a, 'job', first), false);
    await assert.rejects(
      service.run(a, 'job', first, async () => {}),
      { code: 'STALE_LEASE' },
    );
    await assert.rejects(
      service.run(b, 'job', second, async (tx) => {
        await tx.put('north', 'jobs', { id: 'job', done: true });
        vi.advanceTimersByTime(100);
      }),
      { code: 'STALE_LEASE' },
    );
    assert.equal(await store.get('north', 'jobs', 'job'), undefined);
    const third = await service.acquire(b, 'job', 100);
    await service.run(b, 'job', third, (tx) => tx.put('north', 'jobs', { id: 'job', done: true }));
    assert.equal(await service.release(b, 'job', third), true);
    assert.equal((await service.acquire(a, 'job', 100)).fence, 4);
  } finally {
    vi.useRealTimers();
  }
});
