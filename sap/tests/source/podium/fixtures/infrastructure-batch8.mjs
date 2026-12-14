export function createBatch8AwsFixture() {
  const scope = { account: '111111111111', region: 'ap-south-1' };
  const records = [
    ['vpc', 'vpc-01', []],
    ['subnet', 'subnet-01', ['vpc-01']],
    ['subnet', 'subnet-02', ['vpc-01']],
    ['ec2', 'i-01', ['subnet-01']],
    ['eks', 'eks-01', ['subnet-01', 'subnet-02']],
    ['rds', 'rds-01', ['subnet-02']],
  ].map(([service, id, dependencies]) => ({ ...scope, service, id, dependencies }));
  const calls = [];
  return {
    scope,
    records,
    calls,
    async read(request, service, limit, cursor) {
      calls.push({ request, service, limit, cursor });
      const after = cursor === undefined ? 0 : Number(cursor);
      if (!Number.isSafeInteger(after) || after < 0 || String(after) !== (cursor ?? '0'))
        throw Error('Invalid fixture cursor');
      const rows = records.filter(
        (r) =>
          r.service === service && r.account === request.account && r.region === request.region,
      );
      const items = rows
        .slice(after, after + limit)
        .map((r) => ({ ...r, dependencies: [...r.dependencies] }));
      return {
        items,
        next: after + items.length < rows.length ? String(after + items.length) : null,
      };
    },
  };
}
export function createBatch8DeploymentFixture(createMockDeploymentProvider) {
  const mock = createMockDeploymentProvider(),
    applied = new Set();
  let mode = 'normal';
  const key = (t) => JSON.stringify([t.project, t.environment, t.namespace, t.name]);
  return {
    mock,
    fail(next) {
      if (!['normal', 'partial', 'timeout', 'before'].includes(next)) throw Error('Invalid fault');
      mode = next;
    },
    provider: {
      ...mock.provider,
      async apply(target, workload, operationId, binding) {
        if (mode === 'before') throw Error('Failure before apply');
        mock.failAfterApply(mode === 'partial');
        try {
          await mock.provider.apply(target, workload, operationId, binding);
        } finally {
          if (await mock.provider.matches(target, workload)) applied.add(key(target));
        }
        if (mode === 'timeout') throw Error('Readiness timeout');
      },
      async matches(target, workload) {
        return mode !== 'timeout' && (await mock.provider.matches(target, workload));
      },
      async absent(target) {
        return !applied.has(key(target));
      },
    },
  };
}
