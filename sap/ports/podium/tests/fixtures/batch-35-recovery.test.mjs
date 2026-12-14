import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createSdkFixture } from './sdk-providers.mjs';
import { managementDomainExport } from '@saplings/sdk';

test('domain export retry has stable sequence and cursor, denies foreign scope and rejects changed replay', async () => {
  const fixture = createSdkFixture();
  try {
    const { sdk } = fixture;
    const ctx = fixture.context('fixture-alpha', 'author', [
      'console:domain-export',
      'data:export',
      'projects:read',
    ]);
    for (let i = 0; i < 205; i++)
      await sdk.store.put(ctx.tenantId, 'projects', {
        id: String(i).padStart(4, '0'),
        name: 'Project ' + i,
      });
    const start = '98b0c75c-529a-4c74-aace-ec8f61adb945';
    const first = await managementDomainExport(sdk, ctx, 'projects', undefined, start);
    assert.deepEqual(first, await managementDomainExport(sdk, ctx, 'projects', undefined, start));
    assert.equal(first.items.length, 100);
    assert.ok(first.next);
    const second = await managementDomainExport(sdk, ctx, 'projects', first.next);
    const retry = await managementDomainExport(sdk, ctx, 'projects', first.next);
    assert.deepEqual(second, retry);
    assert.equal(second.manifest.previousDigest, first.manifest.digest);
    assert.equal(second.manifest.sequence, 2);
    await assert.rejects(
      managementDomainExport(sdk, { ...ctx, actorId: 'other' }, 'projects', first.next),
    );
    const third = await managementDomainExport(sdk, ctx, 'projects', second.next);
    assert.equal(third.items.length, 5);
    assert.equal(third.manifest.complete, true);
    await sdk.store.put(ctx.tenantId, 'projects', { id: '0100', name: 'changed' });
    await assert.rejects(
      managementDomainExport(sdk, ctx, 'projects', first.next),
      /Export page changed/,
    );
  } finally {
    await fixture.close();
  }
});

test('ticket assignment requires current revision and active support role', async () => {
  const fixture = createSdkFixture();
  try {
    const { sdk } = fixture;
    const ctx = fixture.context('fixture-alpha', 'manager', [
      'capabilities:SAAS-178:create',
      'capabilities:SAAS-178:update',
      'tickets:manage',
    ]);
    await sdk.store.put(ctx.tenantId, 'roles', { id: 'support', permissions: ['tickets:manage'] });
    await sdk.store.put(ctx.tenantId, 'users', { id: 'agent', verified: true, roles: ['support'] });
    await sdk.store.put(ctx.tenantId, 'users', { id: 'ordinary', verified: true, roles: [] });
    const ticket = await sdk.invokeCapability(ctx, 'SAAS-178', 'create', {
      subject: 'Help',
      body: 'Fixture',
    });
    const input = {
      action: 'assign',
      id: ticket.id,
      expectedRevision: ticket.revision,
      assigneeId: 'agent',
    };
    await assert.rejects(
      sdk.invokeCapability(ctx, 'SAAS-178', 'update', { ...input, assigneeId: 'ordinary' }),
    );
    const assigned = await sdk.invokeCapability(ctx, 'SAAS-178', 'update', input);
    assert.equal(assigned.assigneeId, 'agent');
    assert.equal(assigned.revision, ticket.revision + 1);
    await assert.rejects(sdk.invokeCapability(ctx, 'SAAS-178', 'update', input), /Ticket changed/);
  } finally {
    await fixture.close();
  }
});
