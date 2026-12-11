import { createHash } from 'node:crypto';
import { createMockTenantRuntime, fixtureTenantSetup } from '../../src/server/runtime-tenant.ts';

/** Development-only exact-scope seed. No real identity, billing or cloud provider. */
export async function createTenantScenarioFixture(store) {
  const target = (tenantId) => ({
    projectId: 'fixture-portal',
    tenantId,
    environment: 'development',
  });
  const targets = {
    empty: target('empty'),
    active: target('active'),
    suspended: target('suspended'),
    failure: target('failure'),
  };
  const failureId =
    'fixture-' +
    createHash('sha256')
      .update(
        JSON.stringify([
          targets.failure.projectId,
          targets.failure.tenantId,
          targets.failure.environment,
        ]),
      )
      .digest('hex');
  const fixture = createMockTenantRuntime(store, {
    regions: ['default'],
    setup: fixtureTenantSetup,
    readiness: async (ctx) => ({
      identity: true,
      entitlement: true,
      runtime: ctx.tenantId !== failureId,
    }),
  });
  try {
    for (const name of ['active', 'suspended']) {
      const record = await fixture.provider.status(targets[name], 'seed');
      if (!record)
        await fixture.provider.provision(targets[name], 'seed', name, {
          operationKey: 'seed-' + name,
          reason: 'Fixture seed',
          region: 'default',
        });
    }
    const current = await fixture.provider.status(targets.suspended, 'seed');
    if (current.status === 'active')
      await fixture.provider.transition(targets.suspended, 'seed', current.revision, 'suspend', {
        operationKey: 'seed-suspend',
        reason: 'Fixture suspension',
      });
    return { ...fixture, targets };
  } catch (error) {
    await fixture.close();
    throw error;
  }
}
