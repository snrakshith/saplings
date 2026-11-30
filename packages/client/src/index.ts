/** An endpoint describes its complete input and output at compile time. Validate untrusted responses separately. */
export interface Endpoint<Input, Output> {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string | ((input: Input) => string);
  body?: (input: Input) => unknown;
  parse: (value: unknown) => Output;
}
export class ClientError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ClientError';
  }
}
export interface ClientOptions {
  baseUrl: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  headers?: HeadersInit;
  credentials?: RequestCredentials;
}
export function createClient(options: ClientOptions) {
  const base = new URL(options.baseUrl);
  if (
    !['http:', 'https:'].includes(base.protocol) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash
  )
    throw new Error('Invalid API base URL');
  const timeoutMs = options.timeoutMs ?? 12000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 300000)
    throw new Error('Invalid request timeout');
  const send = options.fetch ?? fetch;
  return {
    async request<I, O>(endpoint: Endpoint<I, O>, input: I, signal?: AbortSignal): Promise<O> {
      const path = typeof endpoint.path === 'function' ? endpoint.path(input) : endpoint.path;
      if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\'))
        throw new Error('Expected an origin-relative path');
      const target = new URL(path, base);
      if (target.origin !== base.origin) throw new Error('API path escaped configured origin');
      const controller = new AbortController();
      const timer = setTimeout(
        () => controller.abort(new DOMException('Request timed out', 'TimeoutError')),
        timeoutMs,
      );
      try {
        const headers = new Headers(options.headers);
        let body: string | undefined;
        if (endpoint.body) {
          body = JSON.stringify(endpoint.body(input));
          if (!headers.has('content-type')) headers.set('content-type', 'application/json');
        }
        const response = await send(target, {
          method: endpoint.method,
          headers,
          body,
          credentials: options.credentials ?? 'same-origin',
          signal: signal ? AbortSignal.any([signal, controller.signal]) : controller.signal,
        });
        if (!response.ok)
          throw new ClientError(response.status, `API returned HTTP ${response.status}`);
        return endpoint.parse(
          response.status === 204 || response.status === 205 ? undefined : await response.json(),
        );
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** Encode scalar query values without interpolating untrusted strings into URLs. */
export function withQuery(
  path: string,
  values: Readonly<Record<string, string | number | boolean | null | undefined>>,
): string {
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\') || path.includes('#'))
    throw new Error('Expected an origin-relative path');
  const url = new URL(path, 'https://query.invalid');
  if (url.origin !== 'https://query.invalid') throw new Error('Invalid query path');
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  return url.pathname + url.search;
}
