import type { Environment } from '../../environments.js';
import { domains, type DomainId } from '../../onboarding.js';
import { parseStarterManifest } from '../discovery/manifest.js';
import type { DraftRepository } from '../draft-repository.js';
import { InputError } from '../input.js';

/** Export an approved native platform revision with validated SDK setup values.
 * This is a Starter-compatible input artifact, not a deployment or proof of runtime state.
 */
export async function onboardingManifest(
  store: DraftRepository,
  projectId: string,
  tenantId: string,
  environment: Environment,
) {
  const [project, tenant, state, drafts] = await Promise.all([
    store.project(projectId),
    store.tenant(projectId, tenantId),
    store.platformReview(projectId, tenantId, environment),
    store.environmentSetup(projectId, tenantId, environment),
  ]);
  if (!state.draft || !state.digest || state.review?.status !== 'approved')
    throw new InputError('Approve the current environment platform revision before export.', 409);
  const missing = (Object.keys(domains) as DomainId[]).filter((id) => !drafts[id]);
  if (missing.length)
    throw new InputError('Save all SDK setup drafts before export: ' + missing.join(', '), 409);
  const setup = Object.fromEntries(
    Object.entries(drafts).map(([id, draft]) => [id, draft.values]),
  );
  const manifest = {
    version: 1,
    kind: 'saplings.starter',
    project: { id: project.id, name: project.name },
    tenant: { id: tenant.id, name: tenant.name },
    config: state.draft.config,
    setup,
  };
  const validated = parseStarterManifest(manifest);
  if (
    validated.config.kingsman.metadata.environment !== environment ||
    validated.config.harbor.metadata.environment !== environment
  )
    throw new InputError('Platform environment mismatch.', 409);
  return {
    ...manifest,
    ...validated,
    environment,
    platformRevision: state.draft.revision,
    platformDigest: state.digest,
    setupRevisions: Object.fromEntries(
      Object.entries(drafts).map(([id, draft]) => [id, draft.revision]),
    ),
    applied: false,
  };
}
