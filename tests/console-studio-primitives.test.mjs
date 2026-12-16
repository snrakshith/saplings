import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  auditMessageCatalog,
  parseMessageCatalog,
} from '../packages/uikit/src/i18n/catalog-audit.ts';
import {
  createTheme,
  themeTokenSnapshot,
  toNativeTypography,
} from '../packages/uikit/src/core/design-system.ts';
import { contrastRatio, textContrast } from '../packages/uikit/src/core/contrast.ts';

test('catalog audit detects missing, empty and incompatible messages', () => {
  const base = parseMessageCatalog('{"a":"Hello {name}","b":"Required","c":"Other"}');
  const target = parseMessageCatalog('{"a":"Bonjour {user}","b":"","d":"Extra"}');
  assert.deepEqual(auditMessageCatalog(base, target), {
    total: 3,
    valid: 0,
    missing: ['c'],
    extra: ['d'],
    incompatible: ['a'],
    empty: ['b'],
  });
  assert.throws(() => parseMessageCatalog('{"__proto__":"bad"}'));
  assert.throws(() => parseMessageCatalog('{"a":{"one":"missing other"}}'));
});

test('WCAG contrast is symmetric, bounded and rejects invalid colors', () => {
  assert.equal(contrastRatio('#000000', '#ffffff'), 21);
  assert.equal(contrastRatio('#ffffff', '#ffffff'), 1);
  assert.equal(textContrast('#ffffff', '#ffffff').normalAA, false);
  assert.equal(textContrast('#ffffff', '#000000').normalAAA, true);
  assert.throws(() => contrastRatio('red', '#000000'));
});

test('shared theme typography, compact spacing and serializable export are deterministic', () => {
  const theme = createTheme('dark', { fontScale: 1.25, density: 'compact', direction: 'rtl' });
  assert.equal(theme.typography.body1.fontSize, '1.25rem');
  assert.equal(toNativeTypography('body1', theme).fontSize, 20);
  assert.equal(theme.spacing(2), '12px');
  const result = themeTokenSnapshot(theme);
  assert.equal(result.direction, 'rtl');
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  assert.throws(() => createTheme('light', { fontScale: 2 }));
});
