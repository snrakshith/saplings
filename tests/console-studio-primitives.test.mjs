import assert from 'node:assert/strict';
import { test } from 'vitest';
import { auditMessageCatalog, parseMessageCatalog } from '../packages/i18n/src/catalog-audit.ts';
import { contrastRatio, textContrast } from '../packages/ui-core/src/contrast.ts';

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
