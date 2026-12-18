// Portable signed ingress core. SAP's standalone snapshot must remain byte-identical.
import { createHash } from 'node:crypto';

export class SignedWebhookError extends Error {
  readonly statusCode: number;
  readonly code: string;
  constructor(code: string, statusCode: number) {
    super('Signed webhook rejected');
    this.code = code;
    this.statusCode = statusCode;
  }
}
export interface SignedPayloadOptions {
  bytes: Uint8Array;
  timestampMs: number;
  now?: number;
  maxAgeMs: number;
  maxFutureMs?: number;
  maxBytes: number;
  verify: (bytes: Uint8Array) => boolean | Promise<boolean>;
}
export interface VerifiedWebhook {
  readonly fingerprint: string;
  /** A fresh copy; provider/host must parse the verified exact bytes, not reserialized JSON. */
  readonly bytes: Uint8Array;
}
const verifiedPayloads = new WeakSet<object>();
const bounded = (n: number, max: number, min = 1) =>
  Number.isSafeInteger(n) && n >= min && n <= max;
export async function verifySignedWebhook(options: SignedPayloadOptions): Promise<VerifiedWebhook> {
  const now = options.now ?? Date.now(),
    future = options.maxFutureMs ?? 0;
  if (
    !bounded(options.maxAgeMs, 7 * 86400000) ||
    !bounded(future, 7 * 86400000, 0) ||
    !bounded(options.maxBytes, 32 * 1024 * 1024) ||
    !Number.isSafeInteger(now)
  )
    throw new TypeError('Invalid webhook policy');
  if (
    !(options.bytes instanceof Uint8Array) ||
    !options.bytes.byteLength ||
    options.bytes.byteLength > options.maxBytes
  )
    throw new SignedWebhookError('INVALID_WEBHOOK_BODY', 413);
  if (
    !Number.isSafeInteger(options.timestampMs) ||
    options.timestampMs < now - options.maxAgeMs ||
    options.timestampMs > now + future
  )
    throw new SignedWebhookError('INVALID_WEBHOOK_SIGNATURE', 401);
  const bytes = Uint8Array.from(options.bytes);
  if ((await options.verify(Uint8Array.from(bytes))) !== true)
    throw new SignedWebhookError('INVALID_WEBHOOK_SIGNATURE', 401);
  const fingerprint = createHash('sha256').update(bytes).digest('hex');
  const verified = Object.freeze({
    fingerprint,
    get bytes() {
      return Uint8Array.from(bytes);
    },
  });
  verifiedPayloads.add(verified);
  return verified;
}
export interface WebhookReceipt {
  readonly scope: string;
  readonly eventId: string;
  readonly fingerprint: string;
}
/** Host owns atomic receipt + business effect. Pending/ambiguous effects must never be silently retried. */
export type AtomicWebhookPort<T> = (receipt: WebhookReceipt, work: () => Promise<T>) => Promise<T>;
export async function dispatchVerifiedWebhook<T>(
  verified: VerifiedWebhook,
  scope: string,
  eventId: string,
  atomic: AtomicWebhookPort<T>,
  work: () => Promise<T>,
): Promise<T> {
  if (
    !verifiedPayloads.has(verified) ||
    ![scope, eventId].every(
      (v) =>
        typeof v === 'string' && v.length >= 1 && v.length <= 256 && !/[\s\x00-\x1f\x7f]/.test(v),
    ) ||
    !/^[a-f0-9]{64}$/.test(verified.fingerprint)
  )
    throw new SignedWebhookError('INVALID_WEBHOOK_EVENT', 400);
  return atomic(Object.freeze({ scope, eventId, fingerprint: verified.fingerprint }), work);
}
