import assert from 'node:assert/strict';
import { test } from 'vitest';
import { utcWindow } from '../../src/web/services/product-window.mjs';
const now = Date.parse('2026-12-05T12:00:00Z');
test('UTC inclusive calendar selection becomes a half-open interval', () => {
  assert.deepEqual(utcWindow('2026-12-01', '2026-12-04', now), {
    from: Date.parse('2026-12-01'),
    to: Date.parse('2026-12-05'),
  });
});
test('invalid rollover, reversed, future and excessive windows are denied', () => {
  for (const [a, b] of [
    ['2026-11-31', '2026-12-04'],
    ['2026-12-04', '2026-12-01'],
    ['2026-12-01', '2026-12-05'],
    ['2026-01-01', '2026-12-04'],
  ])
    assert.throws(() => utcWindow(a, b, now));
});
