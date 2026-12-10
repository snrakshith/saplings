/** A bounded JSON client. Authorization and CSRF policy remain the application's responsibility. */
export class HttpRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpRequestError';
  }
}
export interface JsonClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}
export function createJsonClient(options: JsonClientOptions = {}) {
  const base = options.baseUrl ? new URL(options.baseUrl) : undefined;
  if (
    base &&
    (!['http:', 'https:'].includes(base.protocol) ||
      base.username ||
      base.password ||
      base.search ||
      base.hash)
  )
    throw new Error('Invalid API base URL');
  const timeoutMs = options.timeoutMs ?? 12000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 300000)
    throw new Error('Invalid request timeout');
  const send = options.fetch ?? fetch;
  return async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\'))
      throw new Error('Expected a relative API path');
    const target = base ? new URL(path, base) : path;
    if (base && target instanceof URL && target.origin !== base.origin)
      throw new Error('API path escaped configured origin');
    const timeout = new AbortController();
    const timer = setTimeout(
      () => timeout.abort(new DOMException('Request timed out', 'TimeoutError')),
      timeoutMs,
    );
    const signal = init.signal ? AbortSignal.any([init.signal, timeout.signal]) : timeout.signal;
    try {
      const response = await send(target, {
        ...init,
        credentials: init.credentials ?? 'same-origin',
        signal,
      });
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => undefined);
        const message =
          body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
            ? body.error
            : `The API returned HTTP ${response.status}`;
        throw new HttpRequestError(response.status, message);
      }
      if (response.status === 204 || response.status === 205) return undefined as T;
      return (await response.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  };
}
