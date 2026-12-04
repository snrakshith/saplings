/** Native-compatible bearer transport. The caller owns token lifecycle and route policy. */
export class BearerRequestError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 0,
  ) {
    super(message);
    this.name = 'BearerRequestError';
  }
}

export function resolveBearerEndpoint(
  origin: string,
  path: string,
  routes: ReadonlySet<string>,
  allowLocal = false,
) {
  let url;
  try {
    url = new URL(origin);
  } catch {
    throw new BearerRequestError('configuration', 'Use a trusted HTTPS API origin');
  }
  if (
    !routes.has(path) ||
    !/^\/[A-Za-z0-9/_-]+$/.test(path) ||
    path.startsWith('//') ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    (url.protocol !== 'https:' &&
      !(allowLocal && url.protocol === 'http:' && url.hostname === '127.0.0.1'))
  )
    throw new BearerRequestError('configuration', 'Use a trusted HTTPS API origin');
  return new URL(path, url).href;
}

export function createBearerClient(options: {
  origin: string;
  routes: readonly string[];
  allowLocal?: boolean;
  fetcher?: typeof fetch;
  timeout?: number;
}) {
  const { origin, allowLocal = false, fetcher = fetch, timeout = 12000 } = options;
  const routes = new Set(options.routes);
  if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 300000)
    throw new BearerRequestError('configuration', 'Invalid timeout');
  return async (
    token: string,
    path: string,
    body?: unknown,
    key?: string,
    signal?: AbortSignal,
  ): Promise<unknown> => {
    const url = resolveBearerEndpoint(origin, path, routes, allowLocal);
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, timeout);
    try {
      if (controller.signal.aborted) throw new BearerRequestError('cancelled', 'Request cancelled');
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
        throw new BearerRequestError('redirect', 'Unexpected API redirect');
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
        throw new BearerRequestError(code, message, status);
      }
      if (!response.headers.get('content-type')?.includes('application/json'))
        throw new BearerRequestError('protocol', 'Unexpected API response');
      try {
        return await response.json();
      } catch {
        if (controller.signal.aborted) throw Error('Aborted');
        throw new BearerRequestError('protocol', 'Invalid API response');
      }
    } catch (error) {
      if (error instanceof BearerRequestError) throw error;
      throw new BearerRequestError(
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
