import { JwksAuthenticationAdapter, type AuthenticationAdapter } from '@saplings/sdk';

export interface ExternalOidcOptions {
  issuer: string;
  audience: string;
  jwksUrl: string;
  organizationClaim: string;
  /** Resolve current local membership from verified external subject and organization. */
  resolveMembership(input: {
    subject: string;
    organization: string;
  }): Promise<
    { tenantId: string; userId: string; roles: string[]; permissions: string[] } | undefined
  >;
}
export function createExternalOidcAdapter(options: ExternalOidcOptions): AuthenticationAdapter {
  const issuer = new URL(options.issuer);
  const jwks = new URL(options.jwksUrl);
  if (
    issuer.protocol !== 'https:' ||
    issuer.username ||
    issuer.password ||
    issuer.search ||
    issuer.hash ||
    jwks.origin !== issuer.origin ||
    !options.audience.trim() ||
    !options.organizationClaim.trim() ||
    typeof options.resolveMembership !== 'function'
  )
    throw new Error('Trusted OIDC issuer, audience, JWKS and membership resolver required');
  const verifier = new JwksAuthenticationAdapter({
    issuer: options.issuer,
    audience: options.audience,
    jwksUrl: options.jwksUrl,
    tenantClaim: options.organizationClaim,
    // Never grant authority based on provider-supplied roles or permissions.
    rolesClaim: '__saplings_unused_roles',
    permissionsClaim: '__saplings_unused_permissions',
  });
  return {
    async verifyAccessToken(token) {
      const principal = await verifier.verifyAccessToken(token);
      if (!principal) return;
      const membership = await options.resolveMembership({
        subject: principal.userId,
        organization: principal.tenantId,
      });
      if (
        !membership ||
        !membership.tenantId ||
        membership.tenantId.startsWith('__sapling_') ||
        !membership.userId ||
        !Array.isArray(membership.roles) ||
        !Array.isArray(membership.permissions) ||
        [...membership.roles, ...membership.permissions].some(
          (value) => typeof value !== 'string' || !value || value.length > 200,
        )
      )
        return;
      return {
        tenantId: membership.tenantId,
        userId: membership.userId,
        roles: [...membership.roles],
        permissions: [...membership.permissions],
      };
    },
  };
}
