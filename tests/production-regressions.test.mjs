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
