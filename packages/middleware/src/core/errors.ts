import { randomUUID } from 'node:crypto';
import type { ErrorMiddleware, Middleware, MiddlewareConfig, ErrorEnvelope } from './contracts.js';
import { json } from '../response/json.js';
import { getRequestContext, validRequestId } from '../context/request-context.js';

export class HttpError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly statusCode = 400,
    readonly details?: unknown,
  ) {
    super(message);
  }
}
export function notFound(): Middleware {
  return (_req, _res, next) => next(new HttpError('NOT_FOUND', 'Resource not found', 404));
}
/** Mount at a known resource path after its supported methods. Never use as global 404. */
export function methodNotAllowed(...methods: string[]): Middleware {
  if (!methods.length || methods.some((method) => !/^[A-Z]{1,20}$/.test(method)))
    throw new TypeError('Invalid methods');
  const allow = [...new Set(methods)].join(', ');
  return (_req, res, next) => {
    if (!res.headersSent && !res.destroyed && !res.writableEnded) res.setHeader('Allow', allow);
    next(new HttpError('METHOD_NOT_ALLOWED', 'Method not allowed', 405));
  };
}
type Mapping = readonly [number, string, string];
const mapped: Record<string, Mapping> = {
  'entity.parse.failed': [400, 'INVALID_BODY', 'Malformed request body'],
  'entity.too.large': [413, 'PAYLOAD_TOO_LARGE', 'Request body too large'],
  'encoding.unsupported': [415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported content encoding'],
  'charset.unsupported': [415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported character encoding'],
  'request.aborted': [400, 'BODY_ABORTED', 'Request body aborted'],
  'request.size.invalid': [400, 'INVALID_CONTENT_LENGTH', 'Body length mismatch'],
  LIMIT_FILE_SIZE: [413, 'PAYLOAD_TOO_LARGE', 'File too large'],
  LIMIT_FILE_COUNT: [400, 'INVALID_UPLOAD', 'Invalid upload'],
  LIMIT_UNEXPECTED_FILE: [400, 'INVALID_UPLOAD', 'Invalid upload'],
  LIMIT_PART_COUNT: [400, 'INVALID_UPLOAD', 'Invalid upload'],
  LIMIT_FIELD_KEY: [400, 'INVALID_UPLOAD', 'Invalid upload'],
  LIMIT_FIELD_VALUE: [400, 'INVALID_UPLOAD', 'Invalid upload'],
  LIMIT_FIELD_COUNT: [400, 'INVALID_UPLOAD', 'Invalid upload'],
  UNAUTHENTICATED: [401, 'UNAUTHENTICATED', 'Authentication required'],
  FORBIDDEN: [403, 'FORBIDDEN', 'Access denied'],
  NOT_FOUND: [404, 'NOT_FOUND', 'Resource not found'],
  CONFLICT: [409, 'CONFLICT', 'Request conflict'],
  TENANT_FROZEN: [403, 'TENANT_FROZEN', 'Access denied'],
  INVALID_INPUT: [400, 'INVALID_INPUT', 'Invalid request'],
  PAYMENT_MISMATCH: [409, 'PAYMENT_MISMATCH', 'Payment conflict'],
  RATE_LIMITED: [429, 'RATE_LIMITED', 'Too many requests'],
};
function normalize(error: unknown): {
  status: number;
  error: ErrorEnvelope['error'];
} {
  const e = error as { statusCode?: number; status?: number; code?: string; type?: string };
  const candidate = e?.statusCode ?? e?.status ?? 500;
  const status =
    Number.isInteger(candidate) && candidate >= 400 && candidate <= 599 ? candidate : 500;
  if (error instanceof HttpError) {
    // Explicit HttpError text/details are a trusted host contract. Never use it for untrusted provider messages.
    return {
      status,
      error: {
        code: /^[A-Z][A-Z0-9_]{0,63}$/.test(error.code) ? error.code : 'REQUEST_ERROR',
        message: status >= 500 ? 'Unexpected error' : error.message.slice(0, 512),
        ...(status < 500 && error.code === 'VALIDATION_ERROR' && error.details
          ? { details: safeValidationDetails(error.details) }
          : {}),
      },
    };
  }
  const key = e?.type ?? e?.code;
  const match = typeof key === 'string' && Object.hasOwn(mapped, key) ? mapped[key] : undefined;
  if (match) return { status: match[0], error: { code: match[1], message: match[2] } };
  const safeStatus = typeof e?.code === 'string' && e.code.startsWith('LIMIT_') ? 400 : status;
  return {
    status: safeStatus,
    error: {
      code: safeStatus >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
      message: safeStatus >= 500 ? 'Unexpected error' : 'Request rejected',
    },
  };
}
function safeValidationDetails(details: unknown): unknown {
  if (!details || typeof details !== 'object') return undefined;
  const d = details as { target?: unknown; issues?: unknown };
  if (
    typeof d.target !== 'string' ||
    !['body', 'query', 'params', 'headers'].includes(d.target) ||
    !Array.isArray(d.issues)
  )
    return undefined;
  return {
    target: d.target,
    issues: d.issues.slice(0, 32).map((issue) => {
      const data =
        issue && typeof issue === 'object' ? (issue as { code?: unknown; path?: unknown }) : {};
      const code =
        typeof data.code === 'string' && /^[a-z_]{1,64}$/.test(data.code) ? data.code : 'invalid';
      const path = Array.isArray(data.path)
        ? data.path
            .slice(0, 16)
            .map((part: unknown) =>
              typeof part === 'number' && Number.isSafeInteger(part) && part >= 0
                ? part
                : typeof part === 'string' &&
                    (/^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/.test(part) || part === '[field]')
                  ? part
                  : '[field]',
            )
        : [];
      return { code, path, message: 'Invalid value' };
    }),
  };
}
export function normalizeHttpError(error: unknown): {
  status: number;
  error: ErrorEnvelope['error'];
} {
  try {
    return normalize(error);
  } catch {
    return { status: 500, error: { code: 'INTERNAL_ERROR', message: 'Unexpected error' } };
  }
}
const handled = new WeakSet<object>();
export function errorHandler(config: MiddlewareConfig = {}): ErrorMiddleware {
  return (error, req, res, next) => {
    if (res.destroyed || res.writableEnded || handled.has(res)) return;
    handled.add(res);
    if (res.headersSent) return next(error);
    const supplied = res.getHeader('X-Request-ID') ?? req.sapling?.correlationId;
    const id =
      getRequestContext(req)?.requestId ?? (validRequestId(supplied) ? supplied : randomUUID());
    try {
      void Promise.resolve(config.onError?.(error, id)).catch(() => {});
    } catch {}
    const normalized = normalizeHttpError(error);
    if (id) res.setHeader('X-Request-ID', id);
    json(res, normalized.status, {
      error: normalized.error,
      correlationId: id,
    } satisfies ErrorEnvelope);
  };
}
/** For native HTTP: close a partially written response rather than appending an error document. */
export function terminalErrorHandler(config: MiddlewareConfig = {}): ErrorMiddleware {
  const handle = errorHandler(config);
  return (error, req, res) =>
    handle(error, req, res, () => {
      if (!res.destroyed) res.destroy();
    });
}
