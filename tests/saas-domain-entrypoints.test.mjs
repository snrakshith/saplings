import assert from 'node:assert/strict';
import { test } from 'vitest';
import { BillingService } from '@saplings/sdk/billing';
import { BillingService as Metering } from '@saplings/sdk/metering';
import { BillingService as Entitlements } from '@saplings/sdk/entitlements';
import { previewImport, validateImportColumns } from '@saplings/sdk/data-exchange';
import { normalizeCustomDomain } from '@saplings/sdk/branding';
import { referralEligible } from '@saplings/sdk/growth';
import { supportDeadline } from '@saplings/sdk/support';
import { reportingWindow } from '@saplings/sdk/reporting';
import { EventContractRegistry } from '@saplings/sdk';

test('domain exports reuse canonical implementations', async () => {
  assert.equal(BillingService, Metering);
  assert.equal(BillingService, Entitlements);
  for (const domain of [
    'tenancy',
    'workflows',
    'webhooks',
    'notifications',
    'governance',
    'authorization',
    'storage',
  ]) {
    assert.ok(Object.keys(await import('@saplings/sdk/' + domain)).length > 0);
  }
});

test('bounded import dry runs identify bad rows and reject duplicate fields', () => {
  const preview = previewImport([{ name: 'A' }, null], (value) => value);
  assert.equal(preview.canCommit, false);
  assert.deepEqual(preview.valid, [{ row: 1, value: { name: 'A' } }]);
  assert.equal(preview.issues[0].row, 2);
  assert.throws(() => validateImportColumns(['name', ' name ']));
  assert.throws(() => validateImportColumns(['__proto__']));
});

test('branding, growth, support and reporting validate their boundaries', () => {
  assert.equal(normalizeCustomDomain('Portal.Example.com'), 'portal.example.com');
  assert.throws(() => normalizeCustomDomain('https://example.com'));
  assert.throws(() => normalizeCustomDomain('127.0.0.1'));
  const input = {
    referrer: 'a',
    referred: 'b',
    expiresAt: 100,
    now: 99,
    alreadyClaimed: false,
    consented: true,
  };
  assert.equal(referralEligible(input), true);
  assert.equal(referralEligible({ ...input, referred: 'a' }), false);
  assert.equal(referralEligible({ ...input, now: 100 }), false);
  assert.equal(supportDeadline(100, 10, 110).overdue, true);
  assert.equal(reportingWindow(100, 200).includes(200), false);
  assert.throws(() => reportingWindow(200, 100));
});

test('event contracts reject unknown versions and derive tenant from verified context', () => {
  const registry = new EventContractRegistry();
  const actor = { actorId: 'worker', tenantId: 'north' };
  registry.register({
    type: 'order.created',
    version: 1,
    validate: (payload) => {
      if (typeof payload.orderId !== 'string') throw Error('Invalid order');
      return { orderId: payload.orderId };
    },
  });
  assert.deepEqual(
    registry.parse(actor, 'order.created', 1, { orderId: 'one', tenantId: 'south' }),
    { tenantId: 'north', type: 'order.created', version: 1, data: { orderId: 'one' } },
  );
  assert.throws(() => registry.parse(actor, 'order.created', 2, {}));
  assert.throws(() => registry.parse(actor, 'order.created', 1, {}));
});
