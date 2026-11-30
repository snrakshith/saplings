export interface RecordedRequest {
  url: string;
  method: string;
  headers: Headers;
  body: string;
}
export type MockHandler = (request: RecordedRequest) => Response | Promise<Response>;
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
    const response = await handler(call);
    if (request.signal.aborted) throw request.signal.reason;
    return response;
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
