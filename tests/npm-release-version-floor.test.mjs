import { test } from 'vitest';
import assert from 'node:assert/strict';
import { assertVersionFloor, registryLatest } from '../scripts/release/check-npm-version-floor.mjs';

test('release version floor prevents a consolidated package from resetting a published version', () => {
  assert.throws(
    () => assertVersionFloor('@saplings/utils', '0.1.0', '0.19.3'),
    /below published latest/,
  );
  assert.doesNotThrow(() => assertVersionFloor('@saplings/utils', '0.19.3', '0.19.3'));
  assert.doesNotThrow(() => assertVersionFloor('@saplings/utils', '0.20.0', '0.19.3'));
  assert.doesNotThrow(() => assertVersionFloor('@saplings/quality', '0.2.0', undefined));
  assert.doesNotThrow(() => assertVersionFloor('@saplings/quality', '0.0.0', '0.0.0-stage'));
  assert.throws(
    () => assertVersionFloor('@saplings/quality', '0.2.0-beta.2', '0.2.0-beta.10'),
    /below published latest/,
  );
});

test('registry lookups distinguish new packages from transient errors and invalid data', () => {
  assert.equal(
    registryLatest({ status: 0, stdout: '{"latest":"0.19.3"}' }, '@saplings/utils'),
    '0.19.3',
  );
  assert.equal(
    registryLatest({ status: 1, stdout: '{"error":{"code":"E404"}}' }, '@saplings/quality'),
    undefined,
  );
  assert.throws(
    () => registryLatest({ status: 1, stdout: '{"error":{"code":"E503"}}' }, '@saplings/utils'),
    /Unable to verify/,
  );
  assert.throws(
    () => registryLatest({ status: 0, stdout: 'invalid' }, '@saplings/utils'),
    /Invalid registry response/,
  );
});
