import type { Middleware, Request, Response } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { bodyFraming } from '../security/ingress.js';

export interface RawBodyOptions {
  maxBytes: number;
  timeoutMs?: number;
}
interface Capture {
  bytes: Buffer;
  method: string;
  target: string;
}
const captures = new WeakMap<Request, Capture>();
const capturing = new WeakSet<Request>();
const MAX_BYTES = 32 * 1024 * 1024;
export const validRawTarget = (target: unknown): target is string =>
  typeof target === 'string' &&
  target.length <= 8192 &&
  target.startsWith('/') &&
  !target.startsWith('//') &&
  !Array.from(target).some(
    (char) => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127 || char === '#',
  );

/** Mounted Express routers can rewrite req.url; originalUrl is server-side metadata. */
export function requestTarget(req: Request): string | undefined {
  const original = (req as Request & { originalUrl?: unknown }).originalUrl;
  const target = original ?? req.url;
  return validRawTarget(target) ? target : undefined;
}

export function getRawBody(req: Request): Buffer | undefined {
  const capture = captures.get(req);
  return capture && Buffer.from(capture.bytes);
}
export function getCapturedTarget(
  req: Request,
): Readonly<{ method: string; target: string }> | undefined {
  const value = captures.get(req);
  return value && Object.freeze({ method: value.method, target: value.target });
}
export function capturedBody(req: Request): Buffer {
  const capture = captures.get(req);
  if (!capture)
    throw new HttpError('RAW_BODY_REQUIRED', 'Raw request body must be captured first', 400);
  return capture.bytes;
}

const tooLarge = () => new HttpError('PAYLOAD_TOO_LARGE', 'Request body too large', 413);
function closeUnread(req: Request, res: Response) {
  if (req.readableEnded || req.destroyed) return;
  req.pause();
  if (!res.headersSent) {
    res.setHeader('Connection', 'close');
    res.setHeader('Cache-Control', 'no-store');
  }
  // Send the error response before closing the connection; do not drain an unbounded upload.
  const closed = () => res.removeListener('finish', finish);
  const finish = () => {
    res.removeListener('close', closed);
    if (!req.destroyed && !req.readableEnded) req.destroy();
  };
  res.once('finish', finish);
  res.once('close', closed);
}
function readBody(
  req: Request,
  max: number,
  expected: number | undefined,
  timeout: number,
  signal?: AbortSignal,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    let count = 0;
    let settled = false;
    const parts: Buffer[] = [];
    const timer = setTimeout(
      () => fail(new HttpError('BODY_TIMEOUT', 'Request body deadline exceeded', 408)),
      timeout,
    );
    timer.unref();
    const cleanup = () => {
      clearTimeout(timer);
      req.removeListener('data', data);
      req.removeListener('end', end);
      req.removeListener('error', failure);
      req.removeListener('aborted', aborted);
      req.removeListener('close', close);
      signal?.removeEventListener('abort', cancelled);
    };
    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      req.pause();
      cleanup();
      // A remote abort can emit an error after the aborted event. Observe it until close.
      if (!req.closed) {
        const lateError = () => {};
        req.on('error', lateError);
        req.once('close', () => req.removeListener('error', lateError));
      }
      reject(error);
    };
    const data = (chunk: unknown) => {
      if (!Buffer.isBuffer(chunk))
        return fail(new HttpError('INVALID_BODY_STREAM', 'Raw byte stream required', 400));
      count += chunk.length;
      if (count > max) return fail(tooLarge());
      if (expected !== undefined && count > expected)
        return fail(new HttpError('INVALID_CONTENT_LENGTH', 'Body length mismatch', 400));
      parts.push(chunk);
    };
    const end = () => {
      if (settled) return;
      if (expected !== undefined && expected !== count)
        return fail(new HttpError('INVALID_CONTENT_LENGTH', 'Body length mismatch', 400));
      settled = true;
      cleanup();
      resolve(Buffer.concat(parts, count));
    };
    const failure = () =>
      fail(new HttpError('INVALID_BODY_STREAM', 'Request body unavailable', 400));
    const aborted = () => fail(new HttpError('BODY_ABORTED', 'Request body aborted', 400));
    const close = () => {
      if (!req.readableEnded) aborted();
    };
    const cancelled = () => fail(new HttpError('BODY_TIMEOUT', 'Request body cancelled', 408));
    if (signal?.aborted) return cancelled();
    signal?.addEventListener('abort', cancelled, { once: true });
    req.on('error', failure);
    req.once('aborted', aborted);
    req.once('close', close);
    req.once('end', end);
    req.on('data', data);
    if (req.destroyed || req.readableEnded) aborted();
  });
}

/** Consume raw bytes exactly once before JSON/form or gateway verification. */
export function captureRawBody(options: RawBodyOptions): Middleware {
  const max = options.maxBytes;
  const timeout = options.timeoutMs ?? 15_000;
  if (
    !Number.isSafeInteger(max) ||
    max < 1 ||
    max > MAX_BYTES ||
    !Number.isSafeInteger(timeout) ||
    timeout < 1 ||
    timeout > 300_000
  )
    throw new TypeError('Invalid raw body limits');
  return async (req, res, next) => {
    try {
      if (captures.has(req) || capturing.has(req))
        throw new HttpError('BODY_ALREADY_CAPTURED', 'Request body already captured', 400);
      const method = req.method;
      const target = requestTarget(req);
      if (!method || !/^[A-Z]{1,20}$/.test(method) || !target)
        throw new HttpError('INVALID_TARGET', 'Invalid request target', 400);
      const declared = bodyFraming(req, max);
      if (
        req.body !== undefined ||
        req.readableEnded ||
        req.destroyed ||
        req.readableDidRead ||
        req.readableFlowing === true ||
        req.readableEncoding
      )
        throw new HttpError('BODY_ALREADY_CONSUMED', 'Raw request body unavailable', 400);
      capturing.add(req);
      const bytes = await readBody(req, max, declared, timeout, req.saplingSignal);
      captures.set(req, { bytes, method, target });
    } catch (error) {
      if (!res.writableEnded && !res.destroyed) {
        closeUnread(req, res);
        return next(error);
      }
      return;
    }
    if (!res.writableEnded && !res.destroyed) next();
  };
}
