import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createSapling } from '../packages/sdk/dist/index.js';
import { ContractRegistry } from '../packages/sdk/dist/http/api-contracts.js';
import * as m from '../packages/middleware/dist/index.js';

test('MW08 actual SDK contract, flag, entitlement and atomic quota services are transport policy ports', async () => {
  const sdk = createSapling({ app: { id: 'api-policy', environment: 'development' } });
  const actor = {
    tenantId: 'policy-a',
    actorId: 'worker',
    permissions: [
      'billing:meter',
      'billing:read',
      'billing:write',
      'flags:write',
      'contracts:write',
      'contracts:read',
    ],
  };
  await sdk.billing.setQuota(actor, 'requests', 2);
  await sdk.billing.setEntitlement(actor, 'export', true);
  await sdk.flags.set(actor, { key: 'exports', enabled: true });
  const contract = { name: 'export', version: '1.0.0', owner: 'api', schema: { type: 'object' } };
  const contracts = new ContractRegistry(sdk.store, (ctx, permission) =>
    sdk.access.requireService(ctx, permission),
  );
  await contracts.publish(actor, contract);
  const metadata = await contracts.get(actor, contract.name, contract.version);
  assert.equal(metadata.version, contract.version);
  const chain = m.composeMiddleware(
    m.requestContext(),
    m.selectApiVersion([metadata], '1.0.0'),
    m.authenticate({
      bearer: (token) => ({
        tenantId: token,
        userId: actor.actorId,
        permissions: actor.permissions,
      }),
    }),
    m.requireEntitlement(sdk.billing, 'export'),
    m.requireFeatureFlag(sdk.flags, 'exports'),
    m.meterQuota(sdk.billing, { operation: 'exports.create', metric: 'requests', quantity: 2 }),
    (req, res) => m.sendSuccess(res, m.getMeterReceipt(req)),
  );
  const server = createServer((req, res) =>
    chain(req, res, (error) => m.terminalErrorHandler()(error, req, res, () => {})),
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const send = (tenant, id) =>
    fetch(base, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + tenant, 'idempotency-key': id },
    });
  try {
    const both = await Promise.all([send(actor.tenantId, 'same'), send(actor.tenantId, 'same')]);
    assert.deepEqual(
      both.map((r) => r.status),
      [200, 200],
    );
    const receipts = await Promise.all(both.map((r) => r.json()));
    assert.equal(receipts.filter((r) => r.data.replayed).length, 1);
    assert.equal((await sdk.billing.getUsage(actor, 'requests')).quantity, 2);
    assert.equal((await send(actor.tenantId, 'new')).status, 429);
    assert.equal((await send('policy-b', 'same')).status, 403);
    assert.equal((await sdk.billing.getUsage(actor, 'requests')).quantity, 2);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
