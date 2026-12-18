import { createHash } from 'node:crypto';
import { validateRealmConfig } from '@saplings/sdk/kingsman';
import { validateGatewayConfig } from '@saplings/sdk/harbor';
import {
  onboardingFields,
  validateOnboardingValues,
  type OnboardingDomain,
} from '@saplings/types/console';

type Target = { projectId: string; tenantId: string; environment: string; approvedDigest: string };
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Invalid onboarding manifest object.');
  return value as Record<string, unknown>;
};
const revision = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const identifier = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value);

/** The expected digest must be obtained from the trusted current approval service,
 * not from the artifact itself. A digest is not an approval signature. */
export function preflightOnboardingManifest(input: unknown, target: Target) {
  const m = object(input);
  if (
    m.version !== 1 ||
    m.kind !== 'saplings.starter' ||
    m.applied !== false ||
    !identifier(target.projectId) ||
    !identifier(target.tenantId) ||
    !['development', 'test', 'staging', 'production'].includes(target.environment) ||
    !/^[a-f0-9]{64}$/.test(target.approvedDigest) ||
    m.setupDigest !== target.approvedDigest ||
    object(m.project).id !== target.projectId ||
    object(m.tenant).id !== target.tenantId ||
    m.environment !== target.environment ||
    !revision(m.platformRevision)
  )
    throw Error('Manifest approval or deployment scope mismatch.');
  const config = object(m.config);
  const kingsman = validateRealmConfig(config.kingsman);
  const harbor = validateGatewayConfig(config.harbor);
  if (
    kingsman.metadata.environment !== target.environment ||
    harbor.metadata.environment !== target.environment
  )
    throw Error('Native platform environment mismatch.');
  const platformDigest = digest([
    target.projectId,
    target.tenantId,
    target.environment,
    {
      revision: m.platformRevision,
      config: { kingsman: config.kingsman, harbor: config.harbor },
    },
  ]);
  if (m.platformDigest !== platformDigest) throw Error('Native platform digest mismatch.');
  const values = object(m.setup);
  const revisions = object(m.setupRevisions);
  const ids = Object.keys(onboardingFields) as OnboardingDomain[];
  if (Object.keys(values).length !== ids.length || Object.keys(revisions).length !== ids.length)
    throw Error('Complete setup revisions required.');
  const entries = ids
    .map((id) => {
      if (!revision(revisions[id])) throw Error('Invalid setup revision.');
      return [
        id,
        { revision: revisions[id], values: validateOnboardingValues(id, values[id]) },
      ] as const;
    })
    .sort(([a], [b]) => a.localeCompare(b));
  if (!Array.isArray(m.bindings) || m.bindings.length > ids.length)
    throw Error('Invalid adapter bindings.');
  const seen = new Set<string>();
  const bindings = m.bindings
    .map((item: unknown) => {
      const row = object(item);
      if (
        typeof row.domain !== 'string' ||
        !Object.hasOwn(onboardingFields, row.domain) ||
        seen.has(row.domain) ||
        !identifier(row.adapter) ||
        !revision(row.adapterRevision) ||
        !revision(row.draftRevision) ||
        row.draftRevision !== revisions[row.domain]
      )
        throw Error('Invalid or stale adapter binding.');
      seen.add(row.domain);
      return {
        domain: row.domain,
        draftRevision: row.draftRevision,
        adapter: row.adapter,
        adapterRevision: row.adapterRevision,
      };
    })
    .sort((a, b) => a.domain.localeCompare(b.domain));
  if (
    digest([
      target.projectId,
      target.tenantId,
      target.environment,
      platformDigest,
      entries,
      bindings,
    ]) !== target.approvedDigest
  )
    throw Error('SDK setup digest mismatch.');
  return {
    target: {
      projectId: target.projectId,
      tenantId: target.tenantId,
      environment: target.environment,
    },
    setupDigest: target.approvedDigest,
    platformDigest,
    domains: ids.map((id) => ({
      domain: id,
      revision: revisions[id],
      action:
        ['flags', 'workspace', 'billing'].includes(id) && target.environment !== 'production'
          ? 'supported-provisioning'
          : 'review-runtime-configuration',
    })),
    bindingCount: bindings.length,
    applied: false,
  };
}
