import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { policyBudget, type PolicyBudgetOptions } from '../reliability/budget.js';
import {
  verifiedPrincipal,
  validTenantId,
  validIdentityId,
  type VerifiedPrincipal,
} from './principal.js';

const denied = () => new HttpError('FORBIDDEN', 'Access denied', 403);
type Decision = boolean | Promise<boolean>;
function budgeted(options: PolicyBudgetOptions) {
  const run = policyBudget(options);
  return async <T>(
    req: Request,
    operation: string,
    work: (signal: AbortSignal) => T | Promise<T>,
  ) => {
    try {
      return await run(req, operation, work);
    } catch {
      throw new HttpError('POLICY_UNAVAILABLE', 'Authorization policy unavailable', 503);
    }
  };
}
const check = (allowed: boolean) => {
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
  return async (req, res, next) => {
    try {
      await run(verifiedPrincipal(req), req);
    } catch (error) {
      if (res.writableEnded || res.destroyed) return;
      return next(error);
    }
    if (!res.writableEnded && !res.destroyed) next();
  };
}
export const requireTenant = (): Middleware =>
  policy((principal) => {
    if (!validTenantId(principal.tenantId)) throw denied();
  });
export function requireActiveTenant(
  isActive: (tenantId: string, req: Request, signal: AbortSignal) => Decision,
  options: PolicyBudgetOptions = {},
): Middleware {
  if (typeof isActive !== 'function') throw new TypeError('Tenant policy required');
  const run = budgeted(options);
  return policy(async (principal, req) =>
    check(await run(req, 'active-tenant', (signal) => isActive(principal.tenantId, req, signal))),
  );
}
export function requireTenantMatch(
  resolve: (req: Request, signal: AbortSignal) => string | undefined | Promise<string | undefined>,
  options: PolicyBudgetOptions = {},
): Middleware {
  if (typeof resolve !== 'function') throw new TypeError('Tenant resolver required');
  const run = budgeted(options);
  return policy(async (principal, req) => {
    const tenantId = await run(req, 'tenant-match', (signal) => resolve(req, signal));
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
    signal: AbortSignal,
  ) => ResourceIdentity | undefined | Promise<ResourceIdentity | undefined>,
  authorize: (
    principal: VerifiedPrincipal,
    resource: ResourceIdentity,
    req: Request,
    signal: AbortSignal,
  ) => Decision,
  options: PolicyBudgetOptions = {},
): Middleware {
  if (typeof resolve !== 'function' || typeof authorize !== 'function')
    throw new TypeError('Resource resolver and policy required');
  const run = budgeted(options);
  return policy(async (principal, req) => {
    const resource = await run(req, 'resource-resolution', (signal) =>
      resolve(req, principal, signal),
    );
    if (
      !resource ||
      !validIdentityId(resource.id) ||
      !validTenantId(resource.tenantId) ||
      resource.tenantId !== principal.tenantId
    )
      throw denied();
    check(
      await run(req, 'resource-authorization', (signal) =>
        authorize(principal, resource, req, signal),
      ),
    );
  });
}
export function requireOwnership(
  resolve: Parameters<typeof authorizeResource>[0],
  options: PolicyBudgetOptions = {},
): Middleware {
  return authorizeResource(
    resolve,
    (principal, resource) =>
      validIdentityId(resource.ownerId) && resource.ownerId === principal.userId,
    options,
  );
}
