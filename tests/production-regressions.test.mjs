import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createLogger } from '@saplings/observability';
import { resolveTarget } from '../packages/backend-quality/dist/core/target.js';

test('quality paths cannot escape their configured origin', () => {
  assert.equal(resolveTarget('https://example.com', '/health').href, 'https://example.com/health');
  assert.throws(
    () => resolveTarget('https://example.com', 'https://attacker.example/'),
    /off-origin/,
  );
  assert.throws(() => resolveTarget('https://example.com', '//attacker.example/'), /off-origin/);
});

test('logger preserves bounded error details and handles circular causes', async () => {
  let record;
  const log = createLogger({
    serviceName: 'test',
    write: (line) => {
      record = JSON.parse(line);
    },
  });
  const error = new Error('broken');
  error.cause = error;
  await log({ level: 'error', event: 'failure', fields: { error } });
  assert.equal(record.fields.error.message, 'broken');
  assert.equal(record.fields.error.cause, '[Circular]');
});

test('memoize evicts bounded entries and retries rejected promises', async () => {
  const { memoize } = await import('@saplings/uikit/utils');
  let calls = 0;
  const cached = memoize(
    (value) => {
      calls++;
      return value;
    },
    (value) => value,
    { maxSize: 1 },
  );
  cached('a');
  cached('a');
  cached('b');
  cached('a');
  assert.equal(calls, 3);
  let attempts = 0;
  const flaky = memoize(async () => {
    if (++attempts === 1) throw Error('temporary');
    return 'ok';
  });
  await assert.rejects(flaky(), /temporary/);
  assert.equal(await flaky(), 'ok');
  assert.equal(attempts, 2);
});
