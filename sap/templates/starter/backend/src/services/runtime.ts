import { createGrowthManagement } from '@saplings/sdk/growth';
import { createMiner, type MinerStore } from '@saplings/sdk/miner';
import {
  createRemoteConfig,
  previewTargeting,
  type ConfigStore,
  type Definition,
  type ReviewPolicy,
  type ReleaseAuthorization,
  type FlagReferences,
  type Scope,
} from '@saplings/uikit/remote-config';
import { tenantIsActive } from '@saplings/sdk';
import type { ServiceLogin } from './auth.js';
import { project, tenant } from '../config/sapling.js';

const text = (value: unknown) => typeof value === 'string' && value.length <= 120;
const definitions = {
  welcome: {
    audience: 'public',
    schema: {
      version: 1,
      owner: 'platform',
      namespace: 'public',
      fields: { message: { type: 'string', required: true } },
    },
    validate: (value) => Object.keys(value).length === 1 && text(value.message),
  },
  workspace: {
    audience: 'signed-in',
    schema: {
      version: 1,
      owner: 'platform',
      namespace: 'private',
      fields: { message: { type: 'string', required: true } },
    },
    validate: (value) => Object.keys(value).length === 1 && text(value.message),
  },
  'feature-rollout': {
    audience: 'signed-in',
    flag: true,
    targetAttributes: { plan: 'string', blocked: 'boolean', region: 'string', seats: 'number' },
    validate: (value) => {
      try {
        previewTargeting(starterScope, 'feature-rollout', value, 'fixture-validation', '1.0.0', {});
        return true;
      } catch {
        return false;
      }
    },
  },
} satisfies Record<string, Definition>;

export const publicTenantId = 'public-' + project.id;
export const starterScope = {
  projectId: project.id,
  environment: 'development',
  tenantId: tenant.id,
} as const;

export type Services = {
  definitions: typeof definitions;
  growth: ReturnType<typeof createGrowthManagement>;
  config: ReturnType<typeof createRemoteConfig>;
  miner: ReturnType<typeof createMiner>;
};

export function createServices(
  store: ConfigStore & MinerStore,
  options: {
    reviewPolicy?: ReviewPolicy;
    releaseAuthorization?: ReleaseAuthorization;
    flagReferences?: FlagReferences;
    canonicalOutbox?: boolean;
  } = {},
): Services {
  const miner = createMiner({
    store,
    productAnalytics: true,
    minimumReportSubjects: 5,
    reportBreakdowns: { 'starter.viewed': { page: ['home', 'dashboard', 'pricing', 'login'] } },
    schemas: {
      'starter.viewed': { page: 'string' },
      'starter.completed': {},
      'starter.backend': {},
    },
  });
  return {
    definitions,
    growth: createGrowthManagement(store),
    config: createRemoteConfig({
      store,
      definitions,
      publicTenantId,
      reviewPolicy: options.reviewPolicy,
      releaseAuthorization: options.releaseAuthorization,
      flagReferences: options.flagReferences,
      canonicalOutbox: options.canonicalOutbox,
      cohortReference: (scope, id, records) => miner.hasCohort(scope, id, records),
      cohortMembership: (scope, id, subject) =>
        miner.isCohortMember({ ...scope, subject, consent: true }, id),
    }),
    miner,
  };
}

/** Exact Starter application scope; never reuses an expired browser credential. */
export function releaseAuthorizationFor(
  store: Pick<ConfigStore, 'get'>,
  login: ServiceLogin,
  scope: Scope,
): ReleaseAuthorization {
  return async (target, reviewer, key) => {
    if (
      target.projectId !== scope.projectId ||
      target.environment !== scope.environment ||
      !Object.hasOwn(definitions, key)
    )
      return false;
    const isPublic = definitions[key as keyof typeof definitions].audience === 'public';
    if (
      target.tenantId !== (isPublic ? publicTenantId : scope.tenantId) ||
      !(await tenantIsActive(store, scope.tenantId))
    )
      return false;
    const principal = await login.currentPrincipal?.(reviewer);
    return Boolean(
      principal &&
      principal.tenantId === scope.tenantId &&
      principal.permissions.includes('config:review') &&
      (!isPublic || principal.permissions.includes('config:public')),
    );
  };
}

/** Registered Starter consumers use the durable package registry; host integrations
 * must register their consumers before using the flag. Additional external consumers
 * are supplied by a trusted deployment manifest, not by browser requests. */
export function starterFlagReferences(): FlagReferences {
  const raw = process.env.SAPLINGS_FLAG_CONSUMERS;
  // No manifest means no assertion about unmanaged consumers; fail closed.
  const manifest: unknown = raw === undefined ? undefined : JSON.parse(raw);
  if (
    manifest !== undefined &&
    (!manifest || typeof manifest !== 'object' || Array.isArray(manifest))
  )
    throw new Error('Invalid SAPLINGS_FLAG_CONSUMERS manifest.');
  const data = manifest as Record<string, unknown> | undefined;
  return async (_scope, key) => {
    const refs = data && Object.hasOwn(data, key) ? data[key] : undefined;
    if (
      !Array.isArray(refs) ||
      refs.length > 1000 ||
      refs.some(
        (ref) => typeof ref !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,127}$/.test(ref),
      )
    )
      throw new Error('Authoritative flag consumer manifest required.');
    return refs as string[];
  };
}

export async function advanceConfigReleases(
  services: Services,
  scope: Scope,
  onError: () => void = () => {},
) {
  for (const [key, definition] of Object.entries(services.definitions)) {
    try {
      await services.config.runDueRelease(
        { ...scope, tenantId: definition.audience === 'public' ? publicTenantId : scope.tenantId },
        key,
      );
    } catch {
      // A stale claim or unavailable document must not starve the other release jobs.
      onError();
    }
  }
}
