import { createExternalOidcAdapter, type ExternalOidcOptions } from './oidc.js';

/** Auth0 organization-bound API access tokens, not ID tokens. */
export function createAuth0Adapter(options: Omit<ExternalOidcOptions, 'organizationClaim'>) {
  return createExternalOidcAdapter({ ...options, organizationClaim: 'org_id' });
}
