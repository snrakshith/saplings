import { createHash } from 'node:crypto';
import {
  onboardingFields,
  validateOnboardingValues,
  type OnboardingDomain,
  type OnboardingEvidence,
  type SetupValues,
} from '@saplings/types/console';
import type { ActorContext, SaplingSDK } from '@saplings/sdk';
import { RequestError } from './auth.js';
import { provisionOnboarding, recoverOnboarding } from './onboarding-provision.js';
import { fixtureDomains, onboardingFixture } from './onboarding-fixtures.js';

type Scope = { projectId: string; tenantId: string; environment: string };
type Snapshot = Omit<OnboardingEvidence, 'revision' | 'observedAt'>;
const result = (
  stage: Snapshot['stage'],
  detail: string,
  drift: boolean | null = null,
): Snapshot => ({ stage, detail, drift });
const compare = (same: boolean, detail: string) =>
  result(same ? 'Verified' : 'Configured', detail, !same);
export async function observeOnboarding(
  app: SaplingSDK,
  ctx: ActorContext,
  id: OnboardingDomain,
  v: SetupValues,
): Promise<Snapshot> {
  const cfg = app.config;
  switch (id) {
    case 'flags': {
      const { flag, version } = await app.flags.inspect(ctx, String(v.flag));
      if (!cfg.featureFlags.enabled || !flag)
        return {
          ...result('Draft saved', 'SDK flag is absent or flags disabled.', true),
          flagVersion: version,
        };
      const same = flag.enabled === v.enabled && flag.rollout === v.rollout;
      return {
        ...compare(same, 'SDK flag enabled and rollout compared; variants are preserved.'),
        flagVersion: version,
      };
    }
    case 'analytics': {
      await app.access.requireService(ctx, 'console:onboarding:read');
      if (!cfg.analytics.enabled) return result('Draft saved', 'SDK analytics disabled.', true);
      const observed = await app.analytics.count(ctx, { name: v.event, by: 'subjectId' });
      const present = observed.groups.some((g) => g.key === v.subject && g.count > 0);
      return result(
        present ? 'Operational' : 'Configured',
        present
          ? 'SDK recorded the requested event and subject.'
          : 'Analytics enabled; no matching event observed.',
      );
    }
    case 'workspace': {
      const workspaces = await app.workspaces.list(ctx, {
        filter: { name: v.workspace },
        limit: 2,
      });
      if (workspaces.length !== 1)
        return result('Draft saved', 'Unique matching workspace not established.');
      const projects = await app.projects.list(ctx, {
        filter: { name: v.project, workspaceId: workspaces[0].id },
        limit: 2,
      });
      return result(
        projects.length === 1 ? 'Verified' : 'Configured',
        'Matching workspace/project relationship checked; second-member access is not verified.',
      );
    }
    case 'storage': {
      if (!cfg.storage.enabled || cfg.storage.provider !== v.provider)
        return result('Draft saved', 'Storage provider differs or is disabled.', true);
      const page = await app.storage.page(ctx, String(v.object), 20);
      const exists = page.items.some((x) => x.key === v.object);
      return result(
        exists ? 'Verified' : 'Configured',
        'Provider and exact object inventory checked; download and isolation not tested.',
      );
    }
    case 'payments':
      return result(
        cfg.payments.enabled && cfg.payments.provider === v.provider ? 'Configured' : 'Draft saved',
        'Payment provider configuration compared; callback and payment execution require provider evidence.',
        !cfg.payments.enabled || cfg.payments.provider !== v.provider,
      );
    case 'billing': {
      const usage = await app.billing.getUsage(ctx, String(v.metric));
      await app.access.requireService(ctx, 'console:plans:read');
      const plans = (
        await app.store.list<{
          name: string;
          priceMinor: number;
          currency: string;
          features?: string[];
          availability?: string;
        }>(ctx.tenantId, 'plans')
      ).filter((p) => p.name === v.plan);
      const plan =
        plans.length === 1 &&
        plans[0].priceMinor === v.price &&
        plans[0].currency === v.currency &&
        plans[0].features?.length === 1 &&
        plans[0].features[0] === v.feature &&
        (plans[0].availability === undefined || plans[0].availability === 'active');
      const same =
        cfg.billing.enabled &&
        cfg.billing.currency === v.currency &&
        usage.limit === v.quota &&
        plan;
      return result(
        same ? 'Verified' : 'Configured',
        'Plan, currency, feature and monthly quota compared; invoice execution not verified.',
        !same,
      );
    }
    case 'notifications':
      return result(
        cfg.notifications.enabled ? 'Configured' : 'Draft saved',
        'Notifications enablement checked; channel and webhook delivery not verified.',
        cfg.notifications.enabled ? null : true,
      );
    case 'workflows':
      return result(
        cfg.workflows.enabled && cfg.workflows.maxAttempts === v.attempts
          ? 'Configured'
          : 'Draft saved',
        'Workflow retry default compared; handler and job execution not verified.',
        !cfg.workflows.enabled || cfg.workflows.maxAttempts !== v.attempts,
      );
    case 'audit': {
      await app.access.requireService(ctx, 'console:audit:read');
      const events = cfg.audit.enabled ? await app.audit.list(ctx, Number(v.limit)) : [];
      return result(
        cfg.audit.enabled ? (events.length ? 'Verified' : 'Configured') : 'Draft saved',
        'Audit configuration and bounded event read checked; append-only storage policy not verified.',
        !cfg.audit.enabled,
      );
    }
    case 'governance': {
      const collection = String(v.collection);
      const same =
        cfg.services?.dataCollections?.includes(collection) === true &&
        Object.hasOwn(cfg.services?.retentionPolicies ?? {}, collection) &&
        cfg.services?.retentionPolicies?.[collection]?.days === v.days;
      return result(
        same ? 'Verified' : 'Draft saved',
        'Collection allowlist and retention configuration compared; deletion and legal holds not exercised.',
        !same,
      );
    }
    case 'operations': {
      const configured = Object.hasOwn(cfg.services?.providerOperations ?? {}, String(v.operation));
      return result(
        configured ? 'Configured' : 'Draft saved',
        'Driver registration checked; target-specific external operation not executed.',
        !configured,
      );
    }
  }
}
export async function runtimeOnboarding(
  app: SaplingSDK,
  ctx: ActorContext,
  scope: Scope,
  input: Record<string, unknown>,
) {
  if (
    ctx.tenantId !== scope.tenantId ||
    typeof input.domain !== 'string' ||
    !Object.hasOwn(onboardingFields, input.domain) ||
    typeof input.revision !== 'number' ||
    !Number.isSafeInteger(input.revision) ||
    input.revision < 1
  )
    throw new RequestError('Invalid onboarding request.');
  const id = input.domain as OnboardingDomain;
  const revision = input.revision;
  await app.access.requireService(ctx, 'console:onboarding:read');
  const permissions: Partial<Record<OnboardingDomain, string[]>> = {
    flags: ['flags:read'],
    workspace: ['workspaces:read', 'projects:read'],
    storage: ['storage:read'],
    billing: ['billing:read', 'console:plans:read'],
    audit: ['console:audit:read'],
    payments: ['console:payments:read'],
    notifications: ['console:notifications:read'],
    workflows: ['console:jobs:read'],
    governance: ['console:governance:read'],
    operations: ['console:integration-inventory:read'],
  };
  for (const permission of permissions[id] ?? []) await app.access.requireService(ctx, permission);
  let values: SetupValues;
  try {
    values = validateOnboardingValues(id, input.values);
  } catch {
    throw new RequestError('Invalid onboarding values.');
  }
  const key = createHash('sha256')
    .update(JSON.stringify([scope.projectId, scope.tenantId, scope.environment, id, ctx.actorId]))
    .digest('hex');
  const fingerprint = createHash('sha256')
    .update(JSON.stringify([revision, values]))
    .digest('hex');
  const collection = 'onboarding-evidence';
  if (input.action === 'evidence') {
    const saved = await app.store.get<{ fingerprint: string; evidence: OnboardingEvidence }>(
      ctx.tenantId,
      collection,
      key,
    );
    if (
      !saved ||
      saved.fingerprint !== fingerprint ||
      Date.now() < saved.evidence.observedAt ||
      Date.now() - saved.evidence.observedAt >= 60000
    )
      return { evidence: null };
    return { evidence: saved.evidence };
  }
  if (input.action === 'fixture') {
    if (!(fixtureDomains as readonly string[]).includes(id))
      throw new RequestError('Unsupported onboarding fixture.');
    return { fixture: await onboardingFixture(id, values), evidence: null };
  }
  const operationScope = scope.projectId + '/' + scope.environment;
  if (input.action === 'recover') {
    if (
      !['flags', 'workspace', 'billing'].includes(id) ||
      typeof input.operationKey !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(input.operationKey)
    )
      throw new RequestError('Invalid recovery request.');
    return {
      recovery: await recoverOnboarding(
        app,
        ctx,
        operationScope,
        id as 'flags' | 'workspace' | 'billing',
        input.operationKey,
      ),
      evidence: null,
    };
  }
  if (input.action === 'provision') {
    if (
      (id !== 'workspace' && id !== 'billing') ||
      !['development', 'test', 'staging'].includes(scope.environment) ||
      typeof input.operationKey !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(input.operationKey)
    )
      throw new RequestError('Non-production workspace or billing provisioning required.', 403);
    const change = await provisionOnboarding(
      app,
      ctx,
      operationScope,
      id,
      revision,
      values,
      input.operationKey,
    );
    await app.store.delete(ctx.tenantId, collection, key);
    return { change, evidence: null };
  }
  if (input.action === 'apply' || input.action === 'rollback') {
    if (
      id !== 'flags' ||
      !['development', 'test', 'staging'].includes(scope.environment) ||
      !cfgEnabled(app) ||
      typeof input.operationKey !== 'string' ||
      (input.expected !== null && typeof input.expected !== 'string') ||
      (input.action === 'rollback' && typeof input.priorOperationKey !== 'string')
    )
      throw new RequestError(
        'Only enabled non-production SDK flags support onboarding changes.',
        403,
      );
    await app.access.requireService(ctx, 'console:onboarding:write');
    const change = await app.flags.onboardingChange(
      ctx,
      scope.projectId + '/' + scope.environment,
      {
        action: input.action,
        key: String(values.flag),
        enabled: values.enabled === true,
        rollout: Number(values.rollout),
        expected: input.expected,
        operationKey: input.operationKey,
        ...(typeof input.priorOperationKey === 'string' && {
          priorOperationKey: input.priorOperationKey,
        }),
      },
    );
    await app.store.delete(ctx.tenantId, collection, key);
    return { change, evidence: null };
  }
  if (input.action !== 'verify') throw new RequestError('Unknown onboarding action.');
  const observation = await observeOnboarding(app, ctx, id, values);
  const evidence = { ...observation, revision, observedAt: Date.now() };
  await app.store.put(ctx.tenantId, collection, { id: key, fingerprint, evidence });
  return { evidence };
}
const cfgEnabled = (app: SaplingSDK) => app.config.featureFlags.enabled;
