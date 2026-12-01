/** Structural interface implemented by Kingsman's IdentityPlatform. */
export interface AccessTokenVerifier {
  verifyAccessToken(
    token: string,
    options: { audiences: string[] },
  ): Promise<{ sub: string; tenantId: string; scope: string }>;
}

export interface VerifiedMcpPrincipal {
  actorId: string;
  tenantId: string;
}

export function createKingsmanAuthorizer(
  identity: AccessTokenVerifier,
  audience: string,
  allowedTenants: readonly string[],
) {
  if (!audience.trim() || !allowedTenants.length || allowedTenants.some((id) => !id.trim()))
    throw new Error('Explicit MCP audience and tenant allowlist required');
  const tenants = new Set(allowedTenants);
  return async (token: string): Promise<VerifiedMcpPrincipal | undefined> => {
    if (!token || token.length > 16384) return;
    try {
      const claims = await identity.verifyAccessToken(token, { audiences: [audience] });
      if (
        !claims.sub ||
        !tenants.has(claims.tenantId) ||
        typeof claims.scope !== 'string' ||
        !claims.scope.split(/\s+/).includes('saplings:mcp')
      )
        return;
      return Object.freeze({ actorId: claims.sub, tenantId: claims.tenantId });
    } catch {
      return;
    }
  };
}
