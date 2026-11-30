import { sendReadWithRetry } from './retry.js';
import type { Endpoint, ClientOptions } from './types.js';
export type { Endpoint, ClientOptions } from './types.js';
/** An endpoint describes its complete input and output at compile time. Validate untrusted responses separately. */

export class ClientError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ClientError';
  }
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
  const retries = options.readRetries ?? 0;
  if (!Number.isInteger(retries) || retries < 0 || retries > 4)
    throw new Error('Invalid read retries');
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
      const requestSignal = signal
        ? AbortSignal.any([signal, controller.signal])
        : controller.signal;
      const signalForRequest = () => requestSignal;
      try {
        const signal = signalForRequest();
        signal.throwIfAborted();
        const headers = new Headers(options.headers);
        if (options.getHeaders) {
          const resolveHeaders = options.getHeaders;
          const dynamic = new Headers(
            await new Promise<HeadersInit>((resolve, reject) => {
              const abort = () => reject(signal.reason);
              signal.addEventListener('abort', abort, { once: true });
              if (signal.aborted) abort();
              Promise.resolve()
                .then(() => resolveHeaders(signal))
                .then(resolve, reject)
                .finally(() => signal.removeEventListener('abort', abort));
            }),
          );
          dynamic.forEach((value, name) => headers.set(name, value));
        }
        if (signal.aborted) throw signal.reason;
        let body: string | undefined;
        if (endpoint.body) {
          body = JSON.stringify(endpoint.body(input));
          if (!headers.has('content-type')) headers.set('content-type', 'application/json');
        }
        const response = await sendReadWithRetry(
          send,
          target,
          {
            method: endpoint.method,
            headers,
            body,
            credentials: options.credentials ?? 'same-origin',
            redirect: 'error',
            signal,
          },
          retries,
        );
        if (!response.ok) {
          void response.body?.cancel().catch(() => undefined);
          throw new ClientError(response.status, `API returned HTTP ${response.status}`);
        }
        return endpoint.parse(
          response.status === 204 || response.status === 205 ? undefined : await response.json(),
        );
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
