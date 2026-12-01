import { createExternalOidcAdapter, type ExternalOidcOptions } from './oidc.js';

/** Keycloak realm access tokens with an explicitly configured scalar organization mapper. */
export function createKeycloakAdapter(options: ExternalOidcOptions) {
  return createExternalOidcAdapter(options);
}
