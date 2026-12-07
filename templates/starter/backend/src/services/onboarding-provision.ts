import { createHash } from 'node:crypto';
import {
  BillingService,
  ResourceService,
  SaplingError,
  transactionalHttpOperation,
  type ActorContext,
  type SaplingSDK,
} from '@saplings/sdk';
import type { SetupValues } from '@saplings/types/console';

type Domain = 'workspace' | 'billing';
type Plan = {
  id: string;
  name: string;
  priceMinor: number;
  currency: string;
  features: string[];
  availability?: string;
};
const conflict = (message: string): never => {
  throw new SaplingError('CONFLICT', message, 409);
};

export function provisionOperation(scope: string, domain: Domain) {
  return 'onboarding:provision:' + scope + ':' + domain;
}
export async function provisionOnboarding(
  app: SaplingSDK,
  ctx: ActorContext,
  scope: string,
  domain: Domain,
  revision: number,
  values: SetupValues,
  operationKey: string,
) {
  const permissions =
    domain === 'workspace'
      ? ['workspaces:read', 'workspaces:write', 'projects:read', 'projects:write']
      : ['billing:read', 'billing:write', 'plans:write', 'console:plans:read'];
  const authorize = async (tx: typeof app.store) => {
    for (const permission of ['console:onboarding:write', ...permissions])
      await app.access.requireService(ctx, permission, undefined, tx);
  };
  const result = await transactionalHttpOperation(
    app.store,
    ctx,
    {
      operation: provisionOperation(scope, domain),
      key: operationKey,
      method: 'POST',
      input: { revision, values },
    },
    async (tx) => {
      if (domain === 'workspace') {
        const workspaces = new ResourceService('workspaces', tx, app.access, app.audit);
        const projects = new ResourceService('projects', tx, app.access, app.audit);
        const matches = await workspaces.list(ctx, {
          filter: { name: values.workspace },
          limit: 2,
        });
        if (matches.length > 1)
          conflict('Ambiguous workspace; resolve duplicates before onboarding.');
        const workspace = matches[0] ?? (await workspaces.create(ctx, { name: values.workspace }));
        const related = await projects.list(ctx, {
          filter: { name: values.project, workspaceId: workspace.id },
          limit: 2,
        });
        if (related.length > 1)
          conflict('Ambiguous project; resolve duplicates before onboarding.');
        const project =
          related[0] ??
          (await projects.create(ctx, { name: values.project, workspaceId: workspace.id }));
        return {
          status: 200,
          body: { operationKey, workspaceId: workspace.id, projectId: project.id },
        };
      }
      if (!app.config.billing.enabled || app.config.billing.currency !== values.currency)
        conflict('Billing is disabled or the configured currency differs.');
      const billing = new BillingService(tx, app.access, app.audit);
      const matches = (await tx.list<Plan>(ctx.tenantId, 'plans')).filter(
        (plan) => plan.name === values.plan,
      );
      if (matches.length > 1) conflict('Ambiguous plan; resolve duplicates before onboarding.');
      const existing = matches[0];
      if (
        existing &&
        (existing.priceMinor !== values.price ||
          existing.currency !== values.currency ||
          existing.features?.length !== 1 ||
          existing.features[0] !== values.feature ||
          (existing.availability !== undefined && existing.availability !== 'active'))
      )
        conflict('Existing plan differs; use the billing lifecycle to revise it.');
      const quota = await billing.ensureQuota(ctx, String(values.metric), Number(values.quota));
      if (quota.limit !== values.quota)
        conflict('Existing quota differs; use the revision-fenced quota editor.');
      const plan =
        existing ??
        (await billing.createPlan(ctx, {
          name: String(values.plan),
          priceMinor: Number(values.price),
          currency: String(values.currency),
          features: [String(values.feature)],
        }));
      await app.audit.record(
        ctx,
        'billing.onboarding.provisioned',
        'plans',
        plan.id,
        undefined,
        tx,
      );
      return {
        status: 200,
        body: { operationKey, planId: plan.id, quotaRevision: quota.revision ?? 0 },
      };
    },
    authorize,
  );
  return { ...(result.body as Record<string, unknown>), replayed: result.replayed };
}

/** Receipt lookup is scoped to the original actor and operation; no client-provided
 * collection or operation name. An absent receipt is not proof of failure. */
export async function recoverOnboarding(
  app: SaplingSDK,
  ctx: ActorContext,
  scope: string,
  domain: 'flags' | Domain,
  key: string,
) {
  const operation =
    domain === 'flags' ? 'onboarding:flag:' + scope : provisionOperation(scope, domain);
  const id = createHash('sha256')
    .update(JSON.stringify([ctx.actorId, operation, 'POST', key]))
    .digest('hex');
  const receipt = await app.store.get<{ result?: { body: unknown }; compacted?: boolean }>(
    ctx.tenantId,
    'transactional-http',
    id,
  );
  return receipt?.result && !receipt.compacted
    ? { state: 'recorded', change: receipt.result.body }
    : { state: 'unknown', change: null };
}
