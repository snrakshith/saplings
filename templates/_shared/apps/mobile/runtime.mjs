import {
  BearerRequestError,
  createBearerClient,
  resolveBearerEndpoint,
} from '@saplings/uikit/client';

export { BearerRequestError as MobileRequestError };
const paths = ['/api/session', '/api/schema', '/api/records', '/api/push', '/api/mobile-config'];
const routes = new Set(paths);

export function resolveEndpoint(origin, path, allowLocal = false) {
  return resolveBearerEndpoint(origin, path, routes, allowLocal);
}

export function createMobileClient(options) {
  const call = createBearerClient({ ...options, routes: paths });
  return (token, body, key, signal, path = '/api/records') => call(token, path, body, key, signal);
}

export function validateSession(session, schema) {
  if (
    typeof session?.tenantId !== 'string' ||
    !session.tenantId ||
    typeof session?.actorId !== 'string' ||
    !session.actorId ||
    typeof schema?.canWrite !== 'boolean'
  )
    throw new BearerRequestError('protocol', 'Invalid session response');
  return { tenantId: session.tenantId, actorId: session.actorId, canWrite: schema.canWrite };
}

export function validateRecords(value) {
  if (
    !Array.isArray(value) ||
    value.length > 100 ||
    value.some(
      (row) =>
        !row ||
        typeof row.id !== 'string' ||
        !row.id ||
        (row.result !== undefined &&
          (!row.result ||
            typeof row.result !== 'object' ||
            (row.result.task !== undefined && typeof row.result.task !== 'string') ||
            (row.result.status !== undefined && typeof row.result.status !== 'string'))),
    )
  )
    throw new BearerRequestError('protocol', 'Invalid records response');
  return value;
}

export function validatePush(value) {
  if (
    value?.simulated !== true ||
    !['registered', 'revoked', 'simulated_delivery'].includes(value.status)
  )
    throw new BearerRequestError('protocol', 'Invalid simulated delivery response');
  return value.status;
}
