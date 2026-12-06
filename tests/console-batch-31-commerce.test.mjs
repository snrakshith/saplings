import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  createSapling,
  defineSaplingConfig,
  managementCommerceAvailability,
  managementPlanVersion,
  managementPlanArchive,
  managementPlanMapping,
} from '../packages/sdk/dist/index.js';
const ctx = { tenantId: 'alpha', actorId: 'admin', permissions: ['*'] };
const setup = () =>
  createSapling(defineSaplingConfig({ app: { id: 'batch31', environment: 'test' } }));
const terms = { name: 'Basic', priceMinor: 100, currency: 'USD', features: ['basic'] };
test('IDP-12-005/007/008: immutable versions retain subscription terms; archival is fenced', async () => {
  const sdk = setup();
  const plan = await sdk.billing.createPlan(ctx, terms);
  await sdk.store.put(ctx.tenantId, 'subscriptions', {
    id: 'sub',
    planId: plan.id,
    status: 'active',
  });
  const next = await managementPlanVersion(sdk, ctx, {
    id: plan.id,
    expectedVersion: 1,
    ...terms,
    priceMinor: 200,
  });
  assert.equal(next.version, 2);
  assert.equal((await sdk.store.get(ctx.tenantId, 'plans', plan.id)).priceMinor, 100);
  assert.equal((await sdk.store.get(ctx.tenantId, 'subscriptions', 'sub')).planId, plan.id);
  await assert.rejects(
    managementPlanVersion(sdk, ctx, { id: plan.id, expectedVersion: 1, ...terms }),
    /changed/,
  );
  await assert.rejects(
    managementCommerceAvailability(sdk, ctx, 'plans', {
      id: plan.id,
      expected: 'inactive',
      availability: 'active',
    }),
    /Superseded/,
  );
  const req = { id: plan.id, expectedVersion: 1, apply: false };
  assert.equal((await managementPlanArchive(sdk, ctx, req)).activeSubscriptions, 1);
  await assert.rejects(managementPlanArchive(sdk, ctx, { ...req, apply: true }), /blocked/);
  await sdk.store.put(ctx.tenantId, 'subscriptions', {
    id: 'sub',
    planId: plan.id,
    status: 'cancelled',
  });
  await sdk.store.put(ctx.tenantId, 'provider-plan-mappings', {
    id: 'mapping',
    planId: plan.id,
    status: 'active',
  });
  assert.equal((await managementPlanArchive(sdk, ctx, req)).mappingCount, 1);
  await sdk.store.put(ctx.tenantId, 'provider-plan-mappings', {
    id: 'mapping',
    planId: plan.id,
    status: 'archived',
  });
  assert.equal((await managementPlanArchive(sdk, ctx, req)).canArchive, true);
  assert.equal(
    (await managementPlanArchive(sdk, ctx, { ...req, apply: true })).availability,
    'archived',
  );
  assert.equal((await sdk.store.get(ctx.tenantId, 'plans', plan.id)).priceMinor, 100);
  await assert.rejects(managementPlanArchive(sdk, { ...ctx, tenantId: 'beta' }, req), /not found/);
});
test('IDP-12-006: coupon lifecycle preserves usage, detects stale changes and blocks expired reactivation', async () => {
  const sdk = setup();
  await sdk.commerce.coupon(ctx, {
    code: 'FIXTURE',
    discountBps: 1000,
    maxUses: 2,
    perCustomerLimit: 1,
  });
  const original = await sdk.commerce.redeem(ctx, {
    code: 'FIXTURE',
    redemptionId: 'first',
    customerId: 'a',
  });
  const disable = { id: 'FIXTURE', expected: 'active', availability: 'inactive' };
  await managementCommerceAvailability(sdk, ctx, 'coupons', disable);
  await assert.rejects(managementCommerceAvailability(sdk, ctx, 'coupons', disable), /changed/);
  await assert.rejects(
    sdk.commerce.redeem(ctx, { code: 'FIXTURE', redemptionId: 'second', customerId: 'b' }),
    /inactive/,
  );
  assert.deepEqual(
    await sdk.commerce.redeem(ctx, { code: 'FIXTURE', redemptionId: 'first', customerId: 'a' }),
    original,
  );
  assert.equal((await sdk.store.get(ctx.tenantId, 'coupons', 'FIXTURE')).uses, 1);
  await managementCommerceAvailability(sdk, ctx, 'coupons', {
    ...disable,
    expected: 'inactive',
    availability: 'active',
  });
  await managementCommerceAvailability(sdk, ctx, 'coupons', disable);
  await sdk.store.put(ctx.tenantId, 'coupons', {
    id: 'FIXTURE',
    availability: 'inactive',
    uses: 2,
    maxUses: 2,
  });
  await assert.rejects(
    managementCommerceAvailability(sdk, ctx, 'coupons', {
      ...disable,
      expected: 'inactive',
      availability: 'active',
    }),
    /exhausted/,
  );
});

test('IDP-12-008: canonical entitlement and provider mappings fence archival and stale mutations', async () => {
  const sdk = setup(),
    plan = await sdk.billing.createPlan(ctx, terms);
  const base = {
    planId: plan.id,
    kind: 'entitlement',
    reference: 'basic',
    expectedRevision: 0,
    active: true,
  };
  await assert.rejects(
    managementPlanMapping(sdk, ctx, { ...base, reference: 'not-in-plan' }),
    /Feature not in/,
  );
  const a = await managementPlanMapping(sdk, ctx, base);
  const provider = { ...base, kind: 'provider', reference: 'fixture:price' };
  await managementPlanMapping(sdk, ctx, provider);
  await assert.rejects(managementPlanMapping(sdk, ctx, base), /Mapping changed/);
  await assert.rejects(
    managementPlanMapping(sdk, { ...ctx, tenantId: 'foreign' }, base),
    /not found/,
  );
  await managementCommerceAvailability(sdk, ctx, 'plans', {
    id: plan.id,
    expected: 'active',
    availability: 'inactive',
  });
  const req = { id: plan.id, expectedVersion: 1, apply: false };
  const preview = await managementPlanArchive(sdk, ctx, req);
  assert.equal(preview.entitlementMappings, 1);
  assert.equal(preview.providerMappings, 1);
  assert.equal(preview.canArchive, false);
  await managementPlanMapping(sdk, ctx, { ...base, expectedRevision: a.revision, active: false });
  await managementPlanMapping(sdk, ctx, { ...provider, expectedRevision: 1, active: false });
  await managementPlanArchive(sdk, ctx, { ...req, apply: true });
  await assert.rejects(
    managementPlanMapping(sdk, ctx, { ...base, expectedRevision: 2 }),
    /Plan is not active/,
  );
});
test('IDP-12-008: external inventory is scoped, fail closed and rechecked at apply', async () => {
  let mode = 'clear',
    calls = 0;
  const sdk = createSapling(
    defineSaplingConfig({
      app: { id: 'batch31-external', environment: 'test' },
      services: {
        planReferences: {
          mode: 'external',
          async inspect(scope) {
            calls++;
            if (mode === 'error') throw Error('private provider failure');
            return {
              ...scope,
              tenantId: mode === 'foreign' ? 'other' : scope.tenantId,
              complete: mode !== 'partial',
              references: mode === 'blocked' ? 1 : 0,
            };
          },
        },
      },
    }),
  );
  const plan = await sdk.billing.createPlan(ctx, terms);
  await managementCommerceAvailability(sdk, ctx, 'plans', {
    id: plan.id,
    expected: 'active',
    availability: 'inactive',
  });
  const req = { id: plan.id, expectedVersion: 1, apply: false };
  assert.equal((await managementPlanArchive(sdk, ctx, req)).canArchive, true);
  mode = 'blocked';
  await assert.rejects(managementPlanArchive(sdk, ctx, { ...req, apply: true }), /blocked/);
  for (mode of ['foreign', 'partial', 'error']) {
    const preview = await managementPlanArchive(sdk, ctx, req);
    assert.equal(preview.providerReferenceStatus, 'unverified');
    assert.equal(preview.canArchive, false);
  }
  mode = 'clear';
  assert.equal(
    (await managementPlanArchive(sdk, ctx, { ...req, apply: true })).availability,
    'archived',
  );
  assert.equal(calls, 6);
});
