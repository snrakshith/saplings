import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import {
  verifiedPrincipal,
  validTenantId,
  validIdentityId,
  type VerifiedPrincipal,
} from './principal.js';

const denied = () => new HttpError('FORBIDDEN', 'Access denied', 403);
type Decision = boolean | Promise<boolean>;
const check = async (decision: () => Decision) => {
  let allowed: boolean;
  try {
    allowed = await decision();
  } catch {
    throw new HttpError('POLICY_UNAVAILABLE', 'Authorization policy unavailable', 503);
  }
  if (allowed !== true) throw denied();
};
export function requireVerifiedAuth(): Middleware {
  return (req, _res, next) => {
    try {
      verifiedPrincipal(req);
    } catch (error) {
      return next(error);
    }
    next();
  };
}
function policy(
  run: (principal: VerifiedPrincipal, req: Request) => void | Promise<void>,
): Middleware {
  return async (req, _res, next) => {
    try {
      await run(verifiedPrincipal(req), req);
    } catch (error) {
      return next(error);
    }
    next();
  };
}
export const requireTenant = (): Middleware =>
  policy((principal) => {
    if (!validTenantId(principal.tenantId)) throw denied();
  });
export function requireActiveTenant(
  isActive: (tenantId: string, req: Request) => Decision,
): Middleware {
  if (typeof isActive !== 'function') throw new TypeError('Tenant policy required');
  return policy((principal, req) => check(() => isActive(principal.tenantId, req)));
}
export function requireTenantMatch(
  resolve: (req: Request) => string | undefined | Promise<string | undefined>,
): Middleware {
  if (typeof resolve !== 'function') throw new TypeError('Tenant resolver required');
  return policy(async (principal, req) => {
    const tenantId = await resolve(req);
    if (!validTenantId(tenantId) || tenantId !== principal.tenantId) throw denied();
  });
}
function requireClaims(
  field: 'roles' | 'permissions' | 'scopes',
  values: readonly string[],
): Middleware {
  if (!values.length || values.some((value) => !validIdentityId(value)))
    throw new TypeError('Required claims must be explicit');
  return policy((principal) => {
    if (!values.every((value) => principal[field].includes(value))) throw denied();
  });
}
export const requireRoles = (...roles: string[]) => requireClaims('roles', roles);
export const requireVerifiedPermissions = (...permissions: string[]) =>
  requireClaims('permissions', permissions);
export const requireScopes = (...scopes: string[]) => requireClaims('scopes', scopes);
export interface ResourceIdentity {
  tenantId: string;
  id: string;
  ownerId?: string;
}
export function authorizeResource(
  resolve: (
    req: Request,
    principal: VerifiedPrincipal,
  ) => ResourceIdentity | undefined | Promise<ResourceIdentity | undefined>,
  authorize: (principal: VerifiedPrincipal, resource: ResourceIdentity, req: Request) => Decision,
): Middleware {
  if (typeof resolve !== 'function' || typeof authorize !== 'function')
    throw new TypeError('Resource resolver and policy required');
  return policy(async (principal, req) => {
    const resource = await resolve(req, principal);
    if (
      !resource ||
      !validIdentityId(resource.id) ||
      !validTenantId(resource.tenantId) ||
      resource.tenantId !== principal.tenantId
    )
      throw denied();
    await check(() => authorize(principal, resource, req));
  });
}
export function requireOwnership(resolve: Parameters<typeof authorizeResource>[0]): Middleware {
  return authorizeResource(
    resolve,
    (principal, resource) =>
      validIdentityId(resource.ownerId) && resource.ownerId === principal.userId,
  );
}
