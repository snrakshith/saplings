// The host supplies a configured Kingsman IdentityPlatform and current membership lookup.
// Neither request headers nor unverified JWT claims can select a tenant or grant permissions.
const allowedPermissions = new Set([
  'projects:read',
  'projects:write',
  'audit:read',
  'billing:read',
  'billing:write',
  'notifications:read',
  'notifications:write',
]);

export function createProjectAuthorizer({
  identity,
  tenantId,
  audience,
  clientId,
  requiredScope,
  resolvePermissions,
}) {
  if (
    typeof identity?.verifyAccessToken !== 'function' ||
    typeof resolvePermissions !== 'function' ||
    [tenantId, audience, clientId, requiredScope].some(
      (value) => typeof value !== 'string' || !value.trim() || /\s/.test(value),
    )
  )
    throw new Error(
      'Explicit trusted verifier, tenant, audience, client, scope and membership required',
    );
  return async (token) => {
    if (typeof token !== 'string' || !token || token.length > 16384) return;
    try {
      const claims = await identity.verifyAccessToken(token, { audiences: [audience] });
      if (
        !claims ||
        claims.tenantId !== tenantId ||
        claims.client_id !== clientId ||
        typeof claims.sub !== 'string' ||
        !claims.sub ||
        typeof claims.sid !== 'string' ||
        !claims.sid ||
        typeof claims.scope !== 'string' ||
        !claims.scope.split(/\s+/).includes(requiredScope)
      )
        return;
      const permissions = await resolvePermissions({ actorId: claims.sub, tenantId });
      if (
        !Array.isArray(permissions) ||
        !permissions.length ||
        permissions.some((permission) => !allowedPermissions.has(permission))
      )
        return;
      return Object.freeze({
        actorId: claims.sub,
        tenantId,
        permissions: Object.freeze([...new Set(permissions)]),
      });
    } catch {
      return;
    }
  };
}
