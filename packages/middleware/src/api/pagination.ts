import type { Middleware, Request, Response } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { boundedInteger } from '../reliability/budget.js';
import { sendSuccess } from '../response/json.js';

export interface PageInput {
  readonly limit: number;
  readonly cursor?: string;
}
export interface PageOptions {
  defaultLimit?: number;
  maxLimit?: number;
  maxCursorBytes?: number;
}
export interface CursorPage<T> {
  readonly items: readonly T[];
  readonly nextCursor?: string | null;
}
const inputs = new WeakMap<Request, PageInput>();
export const getPageInput = (req: Request) => inputs.get(req);
const invalid = () => new HttpError('INVALID_PAGE', 'Invalid pagination input', 400);
function cursor(value: unknown, max: number): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    Buffer.byteLength(value) <= max &&
    /^[\x21-\x7e]+$/.test(value)
  );
}

export function parsePageInput(query: unknown, options: PageOptions = {}): PageInput {
  const max = boundedInteger(options.maxLimit ?? 100, 1000, 'page maximum');
  const fallback = boundedInteger(
    options.defaultLimit ?? Math.min(25, max),
    max,
    'default page limit',
  );
  const maxCursor = boundedInteger(options.maxCursorBytes ?? 2048, 8192, 'cursor size');
  if (query == null) return Object.freeze({ limit: fallback });
  if (typeof query !== 'object' || Array.isArray(query)) throw invalid();
  const q = query as Record<string, unknown>;
  const raw = Object.hasOwn(q, 'limit') ? q.limit : undefined;
  const after = Object.hasOwn(q, 'cursor') ? q.cursor : undefined;
  if (
    raw !== undefined &&
    (typeof raw !== 'string' || !/^[1-9]\d{0,3}$/.test(raw) || Number(raw) > max)
  )
    throw invalid();
  if (after !== undefined && !cursor(after, maxCursor)) throw invalid();
  return Object.freeze({
    limit: raw === undefined ? fallback : Number(raw),
    ...(after === undefined ? {} : { cursor: after }),
  });
}
/** Only validates transport syntax; pass the opaque cursor to the tenant-scoped data layer. */
export function pageInput(options: PageOptions = {}): Middleware {
  const policy = { ...options };
  parsePageInput(undefined, policy);
  return (req, _res, next) => {
    inputs.delete(req);
    try {
      inputs.set(req, parsePageInput(req.query, policy));
    } catch (error) {
      return next(error);
    }
    next();
  };
}

export function sendPage<T>(res: Response, page: CursorPage<T>, input: PageInput) {
  if (
    !Number.isSafeInteger(input.limit) ||
    input.limit < 1 ||
    input.limit > 1000 ||
    !Array.isArray(page.items) ||
    page.items.length > input.limit ||
    (page.nextCursor != null && !cursor(page.nextCursor, 8192))
  )
    throw new TypeError('Invalid data-layer page');
  return sendSuccess(res, {
    items: page.items,
    page: {
      limit: input.limit,
      nextCursor: page.nextCursor ?? null,
      hasMore: page.nextCursor != null,
    },
  });
}
