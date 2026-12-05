import { createMiner, type MinerStore } from '@saplings/miner';
import {
  createRemoteConfig,
  previewTargeting,
  type ConfigStore,
  type Definition,
  type ReviewPolicy,
  type ReleaseAuthorization,
  type FlagReferences,
} from '@saplings/remote-config';
import { project, tenant } from '../config/sapling.js';

const text = (value: unknown) => typeof value === 'string' && value.length <= 120;
const definitions = {
  welcome: {
    audience: 'public',
    schema: { version: 1, owner: 'platform', namespace: 'public', fields: { message: { type: 'string', required: true } } },
    validate: (value) => Object.keys(value).length === 1 && text(value.message),
  },
  workspace: {
    audience: 'signed-in',
    schema: { version: 1, owner: 'platform', namespace: 'private', fields: { message: { type: 'string', required: true } } },
    validate: (value) => Object.keys(value).length === 1 && text(value.message),
  },
  'feature-rollout': {
    audience: 'signed-in',
    flag: true,
    validate: (value) => {
      try {
        previewTargeting(starterScope, 'feature-rollout', value, 'fixture-validation', '1.0.0', {});
        return true;
      } catch { return false; }
    },
  },
} satisfies Record<string, Definition>;

export const publicTenantId = 'public-' + project.id;
export const starterScope = {
  projectId: project.id,
  environment: 'development',
  tenantId: tenant.id,
} as const;

export function createServices(
  store: ConfigStore & MinerStore,
  options: { reviewPolicy?: ReviewPolicy; releaseAuthorization?: ReleaseAuthorization; flagReferences?: FlagReferences } = {},
) {
  const miner = createMiner({
    store,
    productAnalytics: true,
    schemas: {
      'starter.viewed': { page: 'string' },
      'starter.completed': {},
      'starter.backend': {},
    },
  });
  return {
    definitions,
    config: createRemoteConfig({
      store,
      definitions,
      publicTenantId,
      reviewPolicy: options.reviewPolicy,
      releaseAuthorization: options.releaseAuthorization,
      flagReferences: options.flagReferences,
      cohortReference: (scope, id, records) => miner.hasCohort(scope, id, records),
      cohortMembership: (scope, id, subject) => miner.isCohortMember({ ...scope, subject, consent: true }, id),
    }),
    miner,
  };
}
export type Services = ReturnType<typeof createServices>;
