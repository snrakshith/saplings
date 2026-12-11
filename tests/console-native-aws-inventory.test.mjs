import assert from 'node:assert/strict';
import { test } from 'vitest';
import { nativeAwsInventory } from '../platforms/podium/src/server/infrastructure/native-aws-inventory.ts';
test('native AWS provider binds real caller account, pages and projects only resource identities', async () => {
  const scope = { account: '123456789012', region: 'us-east-1' },
    calls = [];
  let account = scope.account;
  const service = nativeAwsInventory(
    { binary: '/usr/bin/aws', bindings: [scope] },
    async (args) => {
      calls.push(args);
      if (args[0] === 'sts') return { Account: account, Arn: 'private' };
      if (args.includes('--next-token')) return { Vpcs: [{ VpcId: 'vpc-c' }] };
      return {
        Vpcs: [{ VpcId: 'vpc-a', Tags: [{ Value: 'private' }] }, { VpcId: 'vpc-b' }],
        NextToken: 'next',
      };
    },
  );
  const a = await service.read(scope, 'vpc', 1);
  assert.deepEqual(a.items, [{ ...scope, service: 'vpc', id: 'vpc-a', dependencies: [] }]);
  const b = await service.read(scope, 'vpc', 1, a.next);
  assert.equal(b.items[0].id, 'vpc-b');
  const c = await service.read(scope, 'vpc', 1, b.next);
  assert.equal(c.items[0].id, 'vpc-c');
  assert.equal(c.next, null);
  assert.ok(calls.every((x) => !x.includes('private')));
  account = '999999999999';
  await assert.rejects(service.read(scope, 'vpc'), /account mismatch/);
  await assert.rejects(service.read({ ...scope, region: 'us-west-2' }, 'vpc'), /Unconfigured/);
});
