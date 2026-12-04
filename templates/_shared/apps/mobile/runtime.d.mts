export class MobileRequestError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, message: string, status?: number);
}

export type Route = '/api/session' | '/api/schema' | '/api/records' | '/api/push';

export interface SessionIdentity {
  tenantId: string;
  actorId: string;
  canWrite: boolean;
}

export interface MobileRecord {
  id: string;
  result?: Record<string, unknown> & { task?: string; status?: string };
}

export function resolveEndpoint(origin: string, path: Route, allowLocal?: boolean): string;
export function createMobileClient(options: {
  origin: string;
  allowLocal?: boolean;
  fetcher?: typeof fetch;
  timeout?: number;
}): (
  token: string,
  body?: unknown,
  key?: string,
  signal?: AbortSignal,
  path?: Route,
) => Promise<unknown>;

export function validateSession(session: unknown, schema: unknown): SessionIdentity;
export function validateRecords(value: unknown): MobileRecord[];
export function validatePush(value: unknown): 'registered' | 'revoked' | 'simulated_delivery';
