/** Platform-independent transport and session policy; injected fetch for regression tests. */
export class MobileRequestError extends Error {
  constructor(code, message, status = 0) {
    super(message);
    this.name = 'MobileRequestError';
    this.code = code;
    this.status = status;
  }
}

const routes = new Set(['/api/session', '/api/schema', '/api/records', '/api/push']);

export function resolveEndpoint(origin, path, allowLocal = false) {
  let url;
  try {
    url = new URL(origin);
  } catch {
    throw new MobileRequestError('configuration', 'Use a trusted HTTPS API origin');
  }
  if (
    !routes.has(path) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    (url.protocol !== 'https:' &&
      !(allowLocal && url.protocol === 'http:' && url.hostname === '127.0.0.1'))
  )
    throw new MobileRequestError('configuration', 'Use a trusted HTTPS API origin');
  return new URL(path, url).href;
}

export function createMobileClient({
  origin,
  allowLocal = false,
  fetcher = fetch,
  timeout = 12000,
}) {
  return async (token, body, key, signal, path = '/api/records') => {
    const url = resolveEndpoint(origin, path, allowLocal);
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, timeout);
    try {
      if (controller.signal.aborted) throw new MobileRequestError('cancelled', 'Request cancelled');
      const response = await fetcher(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: 'Bearer ' + token,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(key ? { 'Idempotency-Key': key } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
        redirect: 'error',
      });
      if (response.redirected || (response.url && response.url !== url))
        throw new MobileRequestError('redirect', 'Unexpected API redirect');
      if (!response.ok) {
        const status = response.status;
        const code =
          status === 401
            ? 'session'
            : status === 403
              ? 'permission'
              : status === 429
                ? 'limit'
                : 'http';
        const message =
          status === 401
            ? 'Session expired. Sign in again.'
            : status === 403
              ? 'You do not have permission for this action.'
              : status === 429
                ? 'Too many requests. Try again later.'
                : 'Request failed. Please retry.';
        throw new MobileRequestError(code, message, status);
      }
      if (!response.headers.get('content-type')?.includes('application/json'))
        throw new MobileRequestError('protocol', 'Unexpected API response');
      try {
        return await response.json();
      } catch {
        if (controller.signal.aborted) throw Error('Aborted');
        throw new MobileRequestError('protocol', 'Invalid API response');
      }
    } catch (error) {
      if (error instanceof MobileRequestError) throw error;
      throw new MobileRequestError(
        signal?.aborted ? 'cancelled' : controller.signal.aborted ? 'timeout' : 'network',
        signal?.aborted
          ? 'Request cancelled'
          : controller.signal.aborted
            ? 'Request timed out. Try again.'
            : 'Unable to connect. Try again when online.',
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  };
}

export function validateSession(session, schema) {
  if (
    typeof session?.tenantId !== 'string' ||
    !session.tenantId ||
    typeof session?.actorId !== 'string' ||
    !session.actorId ||
    typeof schema?.canWrite !== 'boolean'
  )
    throw new MobileRequestError('protocol', 'Invalid session response');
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
    throw new MobileRequestError('protocol', 'Invalid records response');
  return value;
}

export function validatePush(value) {
  if (
    value?.simulated !== true ||
    !['registered', 'revoked', 'simulated_delivery'].includes(value.status)
  )
    throw new MobileRequestError('protocol', 'Invalid simulated delivery response');
  return value.status;
}
