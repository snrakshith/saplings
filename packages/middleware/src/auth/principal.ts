import type { PrincipalContext, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import {
  getRequestContext,
  updateContextIdentity,
  validRequestId,
} from '../context/request-context.js';

export type CredentialKind = 'bearer' | 'session' | 'apiKey' | 'service' | 'gateway' | 'host';
export interface VerifiedIdentity {
  tenantId: string;
  userId: string;
  roles?: readonly string[];
  permissions?: readonly string[];
  scopes?: readonly string[];
  impersonatorId?: string;
}
export interface VerifiedPrincipal extends VerifiedIdentity {
  readonly tenantId: string;
  readonly userId: string;
  readonly impersonatorId?: string;
  readonly credentialKind: CredentialKind;
  readonly roles: readonly string[];
  readonly permissions: readonly string[];
  readonly scopes: readonly string[];
}
type IdentityCarrier = { sapling?: PrincipalContext };
const verified = new WeakMap<object, VerifiedPrincipal>();
export const validIdentityId = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length >= 1 &&
  value.length <= 256 &&
  !/\s/.test(value) &&
  !Array.from(value).some((char) => char.charCodeAt(0) <= 31 || char.charCodeAt(0) === 127);
export const validTenantId = (value: unknown): value is string =>
  validIdentityId(value) && !value.toLowerCase().startsWith('__sapling_');
const claims = (values: readonly string[] | undefined): readonly string[] => {
  if (values === undefined) return Object.freeze([]);
  if (
    !Array.isArray(values) ||
    values.length > 256 ||
    values.some((value) => !validIdentityId(value))
  )
    throw new HttpError('INVALID_IDENTITY', 'Invalid verified identity', 401);
  return Object.freeze([...new Set(values)]);
};

export function getVerifiedPrincipal(req: object): VerifiedPrincipal | undefined {
  return verified.get(req);
}
export function clearVerifiedPrincipal(req: IdentityCarrier): void {
  verified.delete(req);
  delete req.sapling;
  updateContextIdentity(req);
}

/** Trusted host bridge: call only after real credential verification and tenant policy. */
export function adoptVerifiedIdentity(
  req: IdentityCarrier,
  identity: VerifiedIdentity,
  kind: CredentialKind = 'host',
  correlationId?: string,
): VerifiedPrincipal {
  clearVerifiedPrincipal(req);
  if (
    !identity ||
    !validIdentityId(identity.userId) ||
    !validTenantId(identity.tenantId) ||
    (identity.impersonatorId !== undefined && !validIdentityId(identity.impersonatorId))
  )
    throw new HttpError('INVALID_IDENTITY', 'Invalid verified identity', 401);
  const principal: VerifiedPrincipal = Object.freeze({
    tenantId: identity.tenantId,
    userId: identity.userId,
    impersonatorId: identity.impersonatorId,
    roles: claims(identity.roles),
    permissions: claims(identity.permissions),
    scopes: claims(identity.scopes),
    credentialKind: kind,
  });
  const id =
    getRequestContext(req)?.requestId ??
    (validRequestId(correlationId) ? correlationId : undefined);
  req.sapling = {
    userId: principal.userId,
    tenantId: principal.tenantId,
    correlationId: id,
    ...(identity.roles === undefined ? {} : { roles: [...principal.roles] }),
    ...(identity.permissions === undefined ? {} : { permissions: [...principal.permissions] }),
    ...(principal.impersonatorId === undefined ? {} : { impersonatorId: principal.impersonatorId }),
  };
  verified.set(req, principal);
  updateContextIdentity(req, principal.tenantId, principal.userId);
  return principal;
}

export function verifiedPrincipal(req: Request): VerifiedPrincipal {
  const principal = getVerifiedPrincipal(req);
  if (!principal) throw new HttpError('UNAUTHENTICATED', 'Authentication required', 401);
  return principal;
}
