/** Fetch-native adapter. Does not pretend Node IncomingMessage middleware works in edge runtimes. */
export interface FetchContext {
  readonly requestId: string;
  readonly signal: AbortSignal;
}
export type FetchHandler = (
  request: Request,
  context: FetchContext,
) => Response | Promise<Response>;
export type FetchMiddleware = (
  request: Request,
  context: FetchContext,
  next: () => Promise<Response>,
) => Response | Promise<Response>;
export class FetchHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}
function responseJson(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
export function fetchJson(body: unknown, status = 200): Response {
  if (
    !Number.isSafeInteger(status) ||
    status < 200 ||
    status > 599 ||
    [204, 205, 304].includes(status)
  )
    throw new TypeError('Invalid JSON response status');
  return responseJson(status, body);
}
export interface FetchOptions {
  /** Dispatch/header deadline; a streaming response has its own transport lifecycle. */
  timeoutMs?: number;
  /** Explicitly public only: do not override a host's public cache on uncredentialed requests. */
  publicResponse?: boolean;
}
export function createFetchHandler(
  handler: FetchHandler,
  middleware: readonly FetchMiddleware[] = [],
  options: FetchOptions = {},
): (request: Request) => Promise<Response> {
  const timeout = options.timeoutMs ?? 10000;
  if (
    !Number.isSafeInteger(timeout) ||
    timeout < 1 ||
    timeout > 300000 ||
    middleware.length > 64 ||
    typeof handler !== 'function' ||
    middleware.some((m) => typeof m !== 'function')
  )
    throw new TypeError('Invalid Fetch pipeline');
  const chain = [...middleware],
    publicResponse = options.publicResponse === true;
  return async (request) => {
    const requestId = crypto.randomUUID();
    const controller = new AbortController();
    const context = Object.freeze({ requestId, signal: controller.signal });
    let rejectAbort: (reason: unknown) => void = () => {};
    const aborted = new Promise<never>((_resolve, reject) => {
      rejectAbort = reject;
    });
    const cancel = () => {
      controller.abort();
      rejectAbort(new FetchHttpError(499, 'REQUEST_CANCELLED'));
    };
    const timer = setTimeout(() => {
      controller.abort();
      rejectAbort(new FetchHttpError(504, 'REQUEST_TIMEOUT'));
    }, timeout);
    request.signal.addEventListener('abort', cancel, { once: true });
    if (request.signal.aborted) cancel();
    const dispatch = async (index: number): Promise<Response> => {
      if (controller.signal.aborted) throw new FetchHttpError(499, 'REQUEST_CANCELLED');
      const stage = chain[index];
      if (!stage) return handler(request, context);
      let called = false;
      return stage(request, context, () => {
        if (called) return Promise.reject(new FetchHttpError(500, 'MIDDLEWARE_NEXT_REUSED'));
        called = true;
        return dispatch(index + 1);
      });
    };
    let result: Response;
    try {
      result = await Promise.race([aborted, Promise.resolve().then(() => dispatch(0))]);
      if (!(result instanceof Response) || result.status === 0)
        throw new Error('Invalid Fetch response');
    } catch (error) {
      const safe =
        error instanceof FetchHttpError &&
        Number.isSafeInteger(error.status) &&
        error.status >= 400 &&
        error.status <= 599;
      result = responseJson(safe ? error.status : 500, {
        error: {
          code: safe && /^[A-Z][A-Z0-9_]{0,63}$/.test(error.code) ? error.code : 'INTERNAL_ERROR',
        },
        correlationId: requestId,
      });
    } finally {
      clearTimeout(timer);
      request.signal.removeEventListener('abort', cancel);
    }
    // Fetch network responses can have immutable headers; clone only the response wrapper, not the body.
    const headers = new Headers(result.headers);
    headers.set('X-Request-ID', requestId);
    if (
      !publicResponse ||
      !['GET', 'HEAD'].includes(request.method) ||
      result.status >= 400 ||
      ['authorization', 'cookie', 'x-api-key', 'x-sapling-assertion', 'x-tenant-id'].some((h) =>
        request.headers.has(h),
      ) ||
      headers.has('set-cookie')
    )
      headers.set('Cache-Control', 'no-store');
    return new Response(request.method === 'HEAD' ? null : result.body, {
      status: result.status,
      statusText: result.statusText,
      headers,
    });
  };
}

/** Read actual streamed bytes, not only a client Content-Length hint. Reject malformed UTF-8/JSON. */
export async function readFetchJson(
  request: Request,
  context: FetchContext,
  maxBytes = 65536,
): Promise<unknown> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 32 * 1024 * 1024)
    throw new TypeError('Invalid Fetch body limit');
  if (
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
      request.headers.get('content-type') ?? '',
    ) ||
    (request.headers.has('content-encoding') &&
      request.headers.get('content-encoding') !== 'identity')
  )
    throw new FetchHttpError(415, 'UNSUPPORTED_MEDIA_TYPE');
  const hint = request.headers.get('content-length');
  if (hint !== null && (!/^\d+$/.test(hint) || Number(hint) > maxBytes))
    throw new FetchHttpError(413, 'PAYLOAD_TOO_LARGE');
  if (!request.body || request.bodyUsed) throw new FetchHttpError(400, 'INVALID_BODY');
  const reader = request.body.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  const abort = () => {
    void reader.cancel().catch(() => {});
  };
  context.signal.addEventListener('abort', abort, { once: true });
  try {
    if (context.signal.aborted) throw new FetchHttpError(499, 'REQUEST_CANCELLED');
    while (true) {
      const item = await reader.read();
      if (context.signal.aborted) throw new FetchHttpError(499, 'REQUEST_CANCELLED');
      if (item.done) break;
      size += item.value.byteLength;
      if (size > maxBytes) throw new FetchHttpError(413, 'PAYLOAD_TOO_LARGE');
      chunks.push(item.value);
    }
    if (hint !== null && Number(hint) !== size) throw new FetchHttpError(400, 'INVALID_BODY');
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const c of chunks) {
      bytes.set(c, offset);
      offset += c.byteLength;
    }
    try {
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes), (key, value) => {
        if (['__proto__', 'constructor', 'prototype'].includes(key)) throw Error('Invalid field');
        return value;
      });
    } catch {
      throw new FetchHttpError(400, 'INVALID_BODY');
    }
  } catch (error) {
    abort();
    throw error;
  } finally {
    context.signal.removeEventListener('abort', abort);
    reader.releaseLock();
  }
}
