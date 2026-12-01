import { createExternalOidcAdapter, type ExternalOidcOptions } from './oidc.js';

/** WorkOS Connect OAuth API tokens with an explicit audience, not audience-less session JWTs. */
export function createWorkOSAdapter(options: Omit<ExternalOidcOptions, 'organizationClaim'>) {
  return createExternalOidcAdapter({ ...options, organizationClaim: 'org_id' });
}

export { createWorkosEnterpriseSso, createWorkosDirectorySync } from './enterprise.js';
export type { DirectoryMembership } from './enterprise.js';
