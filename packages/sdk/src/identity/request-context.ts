import { randomUUID } from 'node:crypto';
export interface RequestContext {
  version: 1;
  requestId: string;
  traceId: string;
  tenantId?: string;
  actorId?: string;
  locale?: string;
  region?: string;
  deadlineEpochMs?: number;
}
export type TrustedClaims = { tenantId?: string; actorId?: string };
type ContextOptions = Partial<Omit<RequestContext, 'version' | 'tenantId' | 'actorId'>>;
export function createContext(
  claims: TrustedClaims = {},
  options: ContextOptions = {},
): RequestContext {
  const {
    requestId = randomUUID(),
    traceId = randomUUID(),
    locale,
    region,
    deadlineEpochMs,
  } = options;
  if (deadlineEpochMs !== undefined && !Number.isSafeInteger(deadlineEpochMs))
    throw new Error('Invalid deadline');
  return {
    version: 1,
    requestId,
    traceId,
    tenantId: claims.tenantId,
    actorId: claims.actorId,
    locale,
    region,
    deadlineEpochMs,
  };
}
export function requireTenant(context: RequestContext) {
  if (!context.tenantId?.trim()) throw new Error('Trusted tenant context required');
  return context.tenantId;
}
export function checkDeadline(context: RequestContext, now = Date.now()) {
  if (context.deadlineEpochMs !== undefined && now >= context.deadlineEpochMs)
    throw new Error('Request deadline exceeded');
}
export function serializeContext(ctx: RequestContext): Record<string, string> {
  const fields: Record<string, string> = {
    'x-request-id': ctx.requestId,
    'x-trace-id': ctx.traceId,
  };
  if (ctx.locale) fields['x-locale'] = ctx.locale;
  if (ctx.deadlineEpochMs !== undefined) fields['x-deadline-ms'] = String(ctx.deadlineEpochMs);
  return fields;
}
/** Claims must come from verified authentication, never incoming identity headers. */
export function fromTrustedBoundary(
  headers: Record<string, string | undefined>,
  claims: TrustedClaims,
) {
  const raw = headers['x-deadline-ms'];
  return createContext(claims, {
    requestId: headers['x-request-id'],
    traceId: headers['x-trace-id'],
    locale: headers['x-locale'],
    deadlineEpochMs: raw === undefined ? undefined : Number(raw),
  });
}
