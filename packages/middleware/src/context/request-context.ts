import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { Middleware, Request, Response } from '../core/contracts.js';

export interface RequestMetadata {
  readonly requestId: string;
  readonly startedAt: number;
  readonly tenantId?: string;
  readonly actorId?: string;
}

export interface RequestContextOptions {
  /** Only a host-verified boundary may supply an existing ID. Never trust identity headers. */
  trustedRequestId?: (req: Request) => string | undefined;
  /** Bridge to host metadata (e.g. SAP res.locals.requestId); not an authorization source. */
  onContext?: (context: RequestMetadata, req: Request, res: Response) => void;
}

const storage = new AsyncLocalStorage<{ value: RequestMetadata }>();
const contexts = new WeakMap<object, { value: RequestMetadata }>();
export const validRequestId = (id: unknown): id is string =>
  typeof id === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(id);

export function getRequestContext(req?: object): RequestMetadata | undefined {
  return (req ? contexts.get(req) : storage.getStore())?.value;
}

/** Internal metadata update after verification; ALS context never authorizes a request. */
export function updateContextIdentity(req: object, tenantId?: string, actorId?: string): void {
  const state = contexts.get(req);
  if (state)
    state.value = Object.freeze({
      requestId: state.value.requestId,
      startedAt: state.value.startedAt,
      tenantId,
      actorId,
    });
}

/** Initialize once per HTTP request, before early errors and authentication. */
export function requestContext(options: RequestContextOptions = {}): Middleware {
  return (req, res, next) => {
    const existing = contexts.get(req);
    if (existing) {
      res.setHeader('X-Request-ID', existing.value.requestId);
      return storage.run(existing, () => next());
    }
    const state: { value: RequestMetadata } = {
      value: Object.freeze({ requestId: randomUUID(), startedAt: Date.now() }),
    };
    contexts.set(req, state);
    try {
      const provided = options.trustedRequestId?.(req);
      if (validRequestId(provided))
        state.value = Object.freeze({ ...state.value, requestId: provided });
      res.setHeader('X-Request-ID', state.value.requestId);
      options.onContext?.(state.value, req, res);
    } catch (error) {
      if (!res.headersSent) res.setHeader('X-Request-ID', state.value.requestId);
      return storage.run(state, () => next(error));
    }
    return storage.run(state, () => next());
  };
}
