import { test, vi } from 'vitest';
import assert from 'node:assert/strict';
import { CircuitBreaker, sleep } from '../packages/sdk/dist/runtime/reliability.js';

test('stale successful request cannot close a newer open circuit', async () => {
  const breaker = new CircuitBreaker(1, 1000);
  let finish;
  const old = breaker.run(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await assert.rejects(
    breaker.run(async () => {
      throw Error('dependency');
    }),
    /dependency/,
  );
  finish('old');
  assert.equal(await old, 'old');
  await assert.rejects(
    breaker.run(async () => 'unexpected'),
    { code: 'CIRCUIT_OPEN' },
  );
});

test('late closed-state failure cannot interfere with an active half-open probe', async () => {
  vi.useFakeTimers();
  try {
    const breaker = new CircuitBreaker(1, 1000);
    let failOld;
    const old = breaker.run(
      () =>
        new Promise((_resolve, reject) => {
          failOld = reject;
        }),
    );
    const rejection = assert.rejects(old, /late/);
    await assert.rejects(
      breaker.run(async () => {
        throw Error('open');
      }),
      /open/,
    );
    vi.advanceTimersByTime(1000);
    let finish;
    const probe = breaker.run(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    failOld(Error('late'));
    await rejection;
    await assert.rejects(
      breaker.run(async () => 'unexpected'),
      { code: 'CIRCUIT_OPEN' },
    );
    finish('healthy');
    assert.equal(await probe, 'healthy');
    assert.equal(await breaker.run(async () => 'ready'), 'ready');
  } finally {
    vi.useRealTimers();
  }
});

test('abortable sleep rejects immediately and clears its timer', async () => {
  vi.useFakeTimers();
  try {
    const controller = new AbortController();
    const pending = sleep(300000, controller.signal);
    const rejected = assert.rejects(pending, /shutdown/);
    controller.abort(Error('shutdown'));
    await rejected;
    assert.equal(vi.getTimerCount(), 0);
  } finally {
    vi.useRealTimers();
  }
});
