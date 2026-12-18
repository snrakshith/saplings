import { createHash, randomUUID } from 'node:crypto';
import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { json } from '../response/json.js';
import { getVerifiedPrincipal, validIdentityId, validTenantId } from '../auth/principal.js';
import { requestTarget } from '../parsing/raw-body.js';
import { singletonHeader } from '../security/headers.js';
import { boundedInteger, policyBudget, type PolicyBudgetOptions } from './budget.js';

export type IdempotencyResult = { fingerprint: string; status: number; body: unknown };
export type IdempotencyClaim =
  { state: 'new' | 'pending' | 'conflict' } | { state: 'complete'; result: IdempotencyResult };
export interface IdempotencyStore {
  claim(key: string, fingerprint: string): Promise<IdempotencyClaim>;
  complete(key: string, result: IdempotencyResult): Promise<void>;
}
export interface Reservation {
  readonly key: string;
  readonly fingerprint: string;
  readonly owner: string;
  readonly retentionMs: number;
}
export interface ReservationRecord {
  fingerprint: string;
  owner?: string;
  retentionMs?: number;
  createdAt?: string;
  completedAt?: string;
  result?: IdempotencyResult;
}
export interface DurableIdempotencyStore extends IdempotencyStore {
  reserve(reservation: Reservation): Promise<IdempotencyClaim>;
  commit(reservation: Reservation, result: IdempotencyResult): Promise<void>;
  inspect(key: string): Promise<ReservationRecord | undefined>;
  /** Delete only a completed, expired record in the same atomic operation. */
  pruneCompleted(key: string): Promise<boolean>;
  /** Operator/host only: supply a proven durable business receipt, never infer from age. */
  reconcile(reservation: Reservation, result: IdempotencyResult): Promise<void>;
}
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const MAX_RETENTION = 30 * 86400000;
const MAX_BYTES = 1024 * 1024;
const badPayload = () =>
  new HttpError('INVALID_IDEMPOTENCY_PAYLOAD', 'Expected a bounded JSON value', 400);

/** Strict canonical JSON: sorted object keys, exact array order, finite primitives, bounded traversal. */
export function canonicalIdempotencyJson(value: unknown, maxBytes = 65536): string {
  boundedInteger(maxBytes, MAX_BYTES, 'idempotency bytes');
  const chunks: string[] = [];
  let remaining = maxBytes,
    nodes = 0;
  const active = new Set<object>();
  const append = (s: string) => {
    remaining -= Buffer.byteLength(s);
    if (remaining < 0)
      throw new HttpError('PAYLOAD_TOO_LARGE', 'Idempotency payload too large', 413);
    chunks.push(s);
  };
  const visit = (v: unknown, depth: number) => {
    if (++nodes > 20000 || depth > 32) throw badPayload();
    if (v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) {
      append(JSON.stringify(v));
      return;
    }
    if (typeof v === 'string') {
      if (v.length > remaining)
        throw new HttpError('PAYLOAD_TOO_LARGE', 'Idempotency payload too large', 413);
      append(JSON.stringify(v));
      return;
    }
    if (!v || typeof v !== 'object' || active.has(v)) throw badPayload();
    active.add(v);
    if (Array.isArray(v)) {
      if (v.length > 20000 || Object.keys(v).length !== v.length) throw badPayload();
      append('[');
      for (let i = 0; i < v.length; i++) {
        if (i) append(',');
        const descriptor = Object.getOwnPropertyDescriptor(v, String(i));
        if (!descriptor || !('value' in descriptor)) throw badPayload();
        visit(descriptor.value, depth + 1);
      }
      append(']');
    } else {
      if (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null)
        throw badPayload();
      const keys = Object.keys(v).sort();
      if (keys.length > 20000) throw badPayload();
      append('{');
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (['__proto__', 'prototype', 'constructor'].includes(key)) throw badPayload();
        if (i) append(',');
        if (key.length > remaining)
          throw new HttpError('PAYLOAD_TOO_LARGE', 'Idempotency payload too large', 413);
        append(JSON.stringify(key));
        append(':');
        const descriptor = Object.getOwnPropertyDescriptor(v, key);
        if (!descriptor || !('value' in descriptor)) throw badPayload();
        visit(descriptor.value, depth + 1);
      }
      append('}');
    }
    active.delete(v);
  };
  visit(value, 0);
  return chunks.join('');
}
export function validateReservation(r: Reservation) {
  if (
    !/^[a-f0-9]{64}$/.test(r.key) ||
    !/^[a-f0-9]{64}$/.test(r.fingerprint) ||
    !/^[a-f0-9-]{36}$/.test(r.owner)
  )
    throw new TypeError('Invalid reservation identity');
  boundedInteger(r.retentionMs, MAX_RETENTION, 'retention', 1000);
}
export function expiredReservation(
  record: ReservationRecord | undefined,
  now = Date.now(),
): boolean {
  return Boolean(
    record?.result &&
    record.retentionMs &&
    record.completedAt &&
    now - Date.parse(record.completedAt) >= record.retentionMs,
  );
}
export function reservationClaim(
  record: ReservationRecord | undefined,
  fingerprint: string,
  now = Date.now(),
): IdempotencyClaim {
  if (!record || expiredReservation(record, now)) return { state: 'new' };
  if (record.fingerprint !== fingerprint) return { state: 'conflict' };
  return record.result
    ? { state: 'complete', result: structuredClone(record.result) }
    : { state: 'pending' };
}
export function ownedCompletion(
  record: ReservationRecord | undefined,
  reservation: Reservation,
  result: IdempotencyResult,
  now = Date.now(),
): ReservationRecord {
  validateReservation(reservation);
  if (
    !record ||
    record.owner !== reservation.owner ||
    record.fingerprint !== reservation.fingerprint ||
    result.fingerprint !== reservation.fingerprint ||
    record.retentionMs !== reservation.retentionMs
  )
    throw Error('Invalid reservation owner or fingerprint');
  const body = JSON.parse(canonicalIdempotencyJson(result.body, MAX_BYTES)) as unknown;
  if (!validStatus(result.status)) throw Error('Invalid idempotency status');
  if (record.result) {
    if (
      record.result.status !== result.status ||
      canonicalIdempotencyJson(record.result.body, MAX_BYTES) !==
        canonicalIdempotencyJson(body, MAX_BYTES)
    )
      throw Error('Conflicting reconciliation');
    return record;
  }
  return {
    ...record,
    result: { fingerprint: result.fingerprint, status: result.status, body },
    completedAt: new Date(now).toISOString(),
  };
}
const validStatus = (status: number) =>
  Number.isInteger(status) && status >= 200 && status < 600 && ![204, 205, 304].includes(status);

/** Local development only; production replicas must share a transactional adapter. */
export class MemoryIdempotencyStore implements DurableIdempotencyStore {
  private entries = new Map<string, ReservationRecord>();
  constructor(private maxEntries = 10000) {
    boundedInteger(maxEntries, 1_000_000, 'store entries');
  }
  private put(key: string, value: ReservationRecord) {
    if (!this.entries.has(key) && this.entries.size >= this.maxEntries) {
      for (const [k, v] of this.entries)
        if (reservationClaim(v, v.fingerprint).state === 'new') this.entries.delete(k);
      if (this.entries.size >= this.maxEntries) throw Error('Idempotency store full');
    }
    this.entries.set(key, value);
  }
  async claim(key: string, fingerprint: string): Promise<IdempotencyClaim> {
    const claim = reservationClaim(this.entries.get(key), fingerprint);
    if (claim.state === 'new') this.put(key, { fingerprint });
    return claim;
  }
  async complete(key: string, result: IdempotencyResult) {
    const v = this.entries.get(key);
    if (!v || v.owner || v.fingerprint !== result.fingerprint || v.result)
      throw Error('Invalid reservation');
    v.result = structuredClone(result);
  }
  async reserve(r: Reservation) {
    validateReservation(r);
    const claim = reservationClaim(this.entries.get(r.key), r.fingerprint);
    if (claim.state === 'new')
      this.put(r.key, {
        fingerprint: r.fingerprint,
        owner: r.owner,
        retentionMs: r.retentionMs,
        createdAt: new Date().toISOString(),
      });
    return claim;
  }
  async commit(r: Reservation, result: IdempotencyResult) {
    this.entries.set(r.key, ownedCompletion(this.entries.get(r.key), r, result));
  }
  async inspect(key: string) {
    return structuredClone(this.entries.get(key));
  }
  async pruneCompleted(key: string) {
    return expiredReservation(this.entries.get(key)) && this.entries.delete(key);
  }
  async reconcile(r: Reservation, result: IdempotencyResult) {
    await this.commit(r, result);
  }
}
export interface IdempotencyOptions extends PolicyBudgetOptions {
  maxBytes?: number;
  retentionMs?: number;
}
type StoreFactory<T> = T | ((req: Request) => T);
type Handler = (
  req: Request,
  reservation: Reservation,
) => Promise<{ status: number; body: unknown }>;
const isDurable = (value: IdempotencyStore): value is DurableIdempotencyStore =>
  'reserve' in value &&
  typeof value.reserve === 'function' &&
  'commit' in value &&
  typeof value.commit === 'function';
function build(
  store: StoreFactory<IdempotencyStore>,
  operation: string,
  handler: Handler,
  options: IdempotencyOptions,
  strict: boolean,
): Middleware {
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(operation))
    throw new TypeError('Invalid idempotency operation');
  const maxBytes = boundedInteger(options.maxBytes ?? 65536, MAX_BYTES, 'idempotency bytes');
  const retentionMs = boundedInteger(
    options.retentionMs ?? 86400000,
    MAX_RETENTION,
    'retention',
    1000,
  );
  const budget = policyBudget(options);
  return async (req, res, next) => {
    try {
      const p = getVerifiedPrincipal(req) ?? (!strict ? req.sapling : undefined);
      if (!validTenantId(p?.tenantId) || !validIdentityId(p?.userId))
        throw new HttpError('UNAUTHENTICATED', 'Authentication required', 401);
      const key = singletonHeader(req, 'idempotency-key'),
        target = requestTarget(req);
      if (!key || !/^[\w.:-]{1,128}$/.test(key))
        throw new HttpError('INVALID_IDEMPOTENCY_KEY', 'Valid idempotency key required');
      if (!target || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method ?? ''))
        throw new HttpError('INVALID_IDEMPOTENCY_TARGET', 'Mutation request required');
      const binding = [p.tenantId, p.userId, p.impersonatorId ?? null, operation];
      const fingerprint = digest(
        canonicalIdempotencyJson(
          [binding, req.method, target, req.validated ?? req.body ?? null],
          maxBytes,
        ),
      );
      const reservation: Reservation = Object.freeze({
        // Keep the established key namespace for non-impersonated requests; older
        // reservations conflict safely instead of silently executing the mutation again.
        key: digest(
          JSON.stringify(
            p.impersonatorId ? [...binding, key] : [p.tenantId, p.userId, operation, key],
          ),
        ),
        fingerprint,
        owner: randomUUID(),
        retentionMs,
      });
      const backend = typeof store === 'function' ? store(req) : store;
      const durable = isDurable(backend) ? backend : undefined;
      if (strict && !durable) throw Error('Durable idempotency storage required');
      let claim: IdempotencyClaim;
      try {
        claim = await budget(req, 'idempotency.reserve', () =>
          durable ? durable.reserve(reservation) : backend.claim(reservation.key, fingerprint),
        );
      } catch {
        throw new HttpError('IDEMPOTENCY_UNAVAILABLE', 'Idempotency storage unavailable', 503);
      }
      if (claim.state === 'conflict' || claim.state === 'pending')
        throw new HttpError(
          'IDEMPOTENCY_CONFLICT',
          'Request conflicts with an existing reservation',
          409,
        );
      if (claim.state === 'complete') {
        if (claim.result.fingerprint !== fingerprint || !validStatus(claim.result.status))
          throw Error('Invalid replay record');
        json(
          res,
          claim.result.status,
          JSON.parse(canonicalIdempotencyJson(claim.result.body, maxBytes)),
        );
        return;
      }
      if (claim.state !== 'new') throw Error('Invalid reservation claim');
      if (req.saplingSignal?.aborted || res.destroyed || res.writableEnded) return;
      const result = await handler(req, reservation);
      if (!validStatus(result.status)) throw Error('Invalid idempotent result');
      const body = JSON.parse(canonicalIdempotencyJson(result.body, maxBytes)) as unknown;
      const completed = { fingerprint, status: result.status, body };
      // Complete a known outcome even if the HTTP client has disconnected. No retries or pending theft.
      try {
        await budget({}, 'idempotency.complete', () =>
          durable
            ? durable.commit(reservation, completed)
            : backend.complete(reservation.key, completed),
        );
      } catch {
        throw new HttpError(
          'IDEMPOTENCY_AMBIGUOUS',
          'Idempotency result requires reconciliation',
          503,
        );
      }
      json(res, result.status, body);
    } catch (e) {
      if (!res.destroyed && !res.writableEnded) next(e);
    }
  };
}
/** Legacy trusted-host bridge. Prefer durableIdempotentJson for verified identity and owned claims. */
export function idempotentJson(
  store: StoreFactory<IdempotencyStore>,
  operation: string,
  handler: Handler,
  maxBytes = 65536,
): Middleware {
  return build(store, operation, handler, { maxBytes }, false);
}
export function durableIdempotentJson(
  store: StoreFactory<DurableIdempotencyStore>,
  operation: string,
  handler: Handler,
  options: IdempotencyOptions = {},
): Middleware {
  return build(store, operation, handler, options, true);
}
