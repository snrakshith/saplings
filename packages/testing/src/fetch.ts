import type { RecordedRequest, MockHandler } from './types.js';
export type { RecordedRequest, MockHandler } from './types.js';

/** An isolated fetch fixture. Never use with production credentials or as an HTTP server. */
export function createMockFetch(handler: MockHandler) {
  const calls: RecordedRequest[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    if (request.signal.aborted) throw request.signal.reason;
    const call = {
      url: request.url,
      method: request.method,
      headers: new Headers(request.headers),
      body: await request.text(),
    };
    calls.push(call);
    if (request.signal.aborted) throw request.signal.reason;
    return await new Promise<Response>((resolve, reject) => {
      const abort = () => reject(request.signal.reason);
      request.signal.addEventListener('abort', abort, { once: true });
      if (request.signal.aborted) abort();
      Promise.resolve()
        .then(() => {
          request.signal.throwIfAborted();
          return handler(call);
        })
        .then(resolve, reject)
        .finally(() => request.signal.removeEventListener('abort', abort));
    });
  };
  return {
    fetch: fetcher,
    calls,
    reset: () => {
      calls.length = 0;
    },
  };
}
export function jsonResponse(value: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  if (!headers.has('content-type')) headers.set('content-type', 'application/json');
  return new Response(JSON.stringify(value), { ...init, headers });
}
