import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test, vi } from 'vitest';
import * as core from '@saplings/uikit/core';
import * as search from '@saplings/utils/search';
import { search as rootSearch } from '@saplings/utils';
import {
  debounce as sharedDebounce,
  throttle as sharedThrottle,
} from '@saplings/uikit/utils/es-toolkit';

test('core and search are only modules of the surviving packages', () => {
  const ui = JSON.parse(readFileSync('packages/uikit/package.json', 'utf8'));
  const utils = JSON.parse(readFileSync('packages/utils/package.json', 'utf8'));
  assert.ok(!existsSync('packages/ui-core') && !existsSync('packages/search'));
  assert.ok(ui.exports['./core'] && utils.exports['./search']);
  assert.ok(!utils.dependencies['@saplings/uikit']);
  assert.equal(rootSearch.search, search.search);
  assert.equal(typeof core.createTheme, 'function');
  assert.equal(typeof core.contrastRatio, 'function');
  assert.equal(typeof search.createSqliteSearch, 'function');
  assert.deepEqual(
    search.search([{ title: 'First project' }], 'first', {
      fields: (item) => [item.title],
    }),
    [{ item: { title: 'First project' }, score: 1 }],
  );
});

test('timing implementation is identical for UIKit and search', () => {
  assert.equal(search.debounce, sharedDebounce);
  assert.equal(search.throttle, sharedThrottle);
  vi.useFakeTimers();
  try {
    const calls = [];
    const delayed = search.debounce((value) => calls.push(value), 20);
    delayed(1);
    delayed(2);
    vi.advanceTimersByTime(20);
    assert.deepEqual(calls, [2]);
    delayed(3);
    delayed.flush();
    assert.deepEqual(calls, [2, 3]);
    delayed(4);
    delayed.cancel();
    vi.advanceTimersByTime(20);
    assert.deepEqual(calls, [2, 3]);
  } finally {
    vi.useRealTimers();
  }
});
