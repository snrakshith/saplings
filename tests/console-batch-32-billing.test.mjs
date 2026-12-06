import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createSapling, InMemoryStore } from '../packages/sdk/dist/index.js';

const actor = { tenantId:'batch32-a', actorId:'operator', permissions:['billing:read','billing:write','billing:meter'] };

test('expiring entitlement is audited, tenant scoped and treated as absent after expiry', async () => {
  const store = new InMemoryStore();
  const sdk = createSapling({app:{id:'batch32',environment:'test'},audit:{enabled:true},providers:{store}});
  try {
    const expiresAt = new Date(Date.now()+60000).toISOString();
    await sdk.billing.updateEntitlement(actor,'reports',null,true,expiresAt);
    assert.equal(await sdk.billing.hasEntitlement(actor,'reports'),true);
    assert.equal(await sdk.billing.hasEntitlement({...actor,tenantId:'batch32-b'},'reports'),false);
    assert.ok((await sdk.audit.list(actor)).some(row=>row.action==='entitlement.changed' && row.detail.expiresAt===expiresAt));
    await assert.rejects(sdk.billing.updateEntitlement(actor,'reports',true,false,'invalid'));
    await store.put(actor.tenantId,'entitlements',{id:'reports',enabled:true,expiresAt:new Date(0).toISOString()});
    assert.equal(await sdk.billing.hasEntitlement(actor,'reports'),false);
    await sdk.billing.updateEntitlement(actor,'reports',null,true);
    assert.equal(await sdk.billing.hasEntitlement(actor,'reports'),true);
  } finally { await sdk.lifecycle.close(); }
});

test('concurrent usage replay is counted once and quota rejection leaves counters unchanged', async () => {
  const sdk = createSapling({app:{id:'batch32-meter',environment:'test'}});
  try {
    await sdk.billing.setQuota(actor,'requests',2,'2026-12');
    const results = await Promise.all([sdk.billing.meter(actor,'requests',2,'2026-12','one'),sdk.billing.meter(actor,'requests',2,'2026-12','one')]);
    assert.equal(results.filter(row=>row.replayed===true).length,1);
    await assert.rejects(sdk.billing.meter(actor,'requests',1,'2026-12','two'),{code:'QUOTA_EXCEEDED'});
    assert.equal((await sdk.billing.getUsage(actor,'requests','2026-12')).quantity,2);
    assert.equal((await sdk.billing.getUsage({...actor,tenantId:'batch32-b'},'requests','2026-12')).quantity,0);
    await assert.rejects(sdk.billing.meter(actor,'requests',1,'2026-12','one'),{code:'CONFLICT'});
  } finally { await sdk.lifecycle.close(); }
});
