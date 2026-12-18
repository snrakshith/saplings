import type { IncomingMessage, ServerResponse } from 'node:http';

/** Structural async parser contract; no dependency on a validation implementation. */
export interface AsyncSchema<T = unknown> {
  safeParseAsync(
    input: unknown,
  ): Promise<
    { success: true; data: T } | { success: false; error: { issues: readonly unknown[] } }
  >;
}
export type ValidationTarget = 'body' | 'query' | 'params' | 'headers';
export type ValidationSchemas = Partial<Record<ValidationTarget, AsyncSchema>>;
export type SchemaOutput<S> = S extends AsyncSchema<infer T> ? T : never;
export type ValidatedData<S extends ValidationSchemas> = {
  [K in keyof S]: SchemaOutput<NonNullable<S[K]>>;
};

/** Identity is assigned by trusted host authentication, never by client headers. */
export interface PrincipalContext {
  tenantId?: string;
  userId?: string;
  correlationId?: string;
  roles?: string[];
  permissions?: string[];
  impersonatorId?: string;
}
export interface AuthenticatedPrincipal extends PrincipalContext {
  tenantId: string;
  userId: string;
}
export interface Request<
  TValidated extends Record<string, unknown> = Record<string, unknown>,
> extends IncomingMessage {
  body?: unknown;
  query?: unknown;
  params?: unknown;
  sapling?: PrincipalContext;
  validated?: TValidated;
  saplingSignal?: AbortSignal;
  file?: unknown;
  files?: unknown;
}
export type Response = ServerResponse;
export type Next = (error?: unknown) => void;
export type Middleware<R extends Request = Request, S extends Response = Response> = (
  req: R,
  res: S,
  next: Next,
) => void | Promise<void>;
export type ErrorMiddleware<R extends Request = Request, S extends Response = Response> = (
  error: unknown,
  req: R,
  res: S,
  next: Next,
) => void | Promise<void>;
export interface RequestLogEvent {
  method: string;
  path: string;
  status: number;
  durationMs: number;
  correlationId: string;
}
export interface MiddlewareConfig {
  correlationId?: boolean;
  requestLogging?: boolean;
  /** Inject existing Observability HTTP instrumentation. */
  instrumentation?: Middleware;
  timeoutMs?: number;
  log?: (event: RequestLogEvent) => void;
  onError?: (error: unknown, correlationId?: string) => void;
}
export interface ErrorEnvelope {
  error: { code: string; message: string; details?: unknown };
  correlationId: string;
}
