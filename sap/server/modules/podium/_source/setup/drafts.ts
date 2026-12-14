import type { Environment } from '../../environments.js';
import { domainId } from '../../onboarding.js';
import { InputError, object } from '../input.js';
import type { DraftRepository } from '../draft-repository.js';
import { previewSetup } from './preview.js';
import { setupValues } from './values.js';

export function updateSetupDraft(
  store: DraftRepository,
  projectId: string,
  tenantId: string,
  domain: string,
  input: unknown,
  environment?: Environment,
) {
  if (!domainId(domain)) throw new InputError('Setup area not found.', 404);
  const { revision, values } = object(input);
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0)
    throw new InputError('Provide the current setup revision.');
  const validated = setupValues(domain, values);
  return environment
    ? store.saveEnvironmentSetup(projectId, tenantId, environment, domain, revision, validated)
    : store.saveSetup(projectId, tenantId, domain, revision, validated);
}

export async function previewSetupDraft(
  store: DraftRepository,
  projectId: string,
  tenantId: string,
  domain: string,
  input: unknown,
) {
  if (!domainId(domain)) throw new InputError('Setup area not found.', 404);
  await store.tenant(projectId, tenantId);
  return previewSetup(domain, tenantId, setupValues(domain, input));
}
