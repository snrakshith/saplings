import { test } from 'node:test';
import assert from 'node:assert/strict';
import { health } from './health.mjs';
test('health', () => assert.deepEqual(health(), { status: 'ok' }));
