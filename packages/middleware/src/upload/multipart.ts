import { Readable } from 'node:stream';
import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { captureRawBody, capturedBody } from '../parsing/raw-body.js';
import { boundedInteger, policyBudget, type PolicyBudgetOptions } from '../reliability/budget.js';
import { singletonHeader } from '../security/headers.js';

export interface MemoryUpload {
  readonly fieldname: string;
  readonly originalname: string;
  readonly mimetype: string;
  readonly size: number;
  readonly buffer: Buffer;
}
export type SniffMime = (bytes: Uint8Array) => string | undefined;
export const uploadMismatch = () =>
  new HttpError('UPLOAD_CONTENT_MISMATCH', 'Unsupported file content', 415);
const invalid = () => new HttpError('INVALID_UPLOAD', 'Invalid multipart upload', 400);
const oversized = () => new HttpError('PAYLOAD_TOO_LARGE', 'Upload too large', 413);

/** Conservative signature/UTF-8 detection, not malware analysis or a full format parser. */
export function sniffUploadMime(bytes: Uint8Array): string | undefined {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    return 'image/png';
  if (b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255) return 'image/jpeg';
  if (b.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  if (b.length >= 6 && ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString('ascii')))
    return 'image/gif';
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(b);
    if (
      b.length &&
      !Array.from(text).some((c) => c.charCodeAt(0) < 32 && !['\r', '\n', '\t'].includes(c))
    )
      return 'text/plain';
  } catch {}
  return undefined;
}

interface ScanOptions extends PolicyBudgetOptions {
  sniff?: SniffMime;
  /** Return true only after the file is approved; no storage or business mutation in this callback. */
  scan?: (file: MemoryUpload, signal: AbortSignal) => boolean | Promise<boolean>;
}
export interface MultipartOptions extends ScanOptions {
  field: string;
  allowedMimeTypes: readonly string[];
  maxBytes: number;
  maxFiles?: number;
  maxTotalBytes?: number;
  maxFields?: number;
  maxFieldBytes?: number;
  maxBodyBytes?: number;
  bodyTimeoutMs?: number;
  /** Reject unknown or duplicate scalar fields if set; no bracket nesting. */
  allowedFields?: readonly string[];
}
export const validMime = (m: string) =>
  /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(m) && m.length <= 100;
export const validField = (s: string) =>
  /^[A-Za-z0-9_-]{1,64}$/.test(s) && !['__proto__', 'constructor', 'prototype'].includes(s);
const uploads = new WeakMap<Request, readonly MemoryUpload[]>();
export const getUploads = (req: Request) => uploads.get(req) ?? [];

/** Bounded multipart bytes first; parse exactly once with optional Multer on a private replay stream.
 * No disk artifacts. Use streamUpload for larger raw uploads. Mount before any other parser.
 */
export async function multipartUpload(options: MultipartOptions): Promise<Middleware> {
  const field = options.field;
  const max = boundedInteger(options.maxBytes, 20 * 1024 * 1024, 'file bytes');
  const count = boundedInteger(options.maxFiles ?? 1, 32, 'file count');
  const total = boundedInteger(
    options.maxTotalBytes ?? Math.min(max * count, 24 * 1024 * 1024),
    24 * 1024 * 1024,
    'aggregate file bytes',
  );
  const fields = boundedInteger(options.maxFields ?? 16, 64, 'fields', 0);
  const fieldBytes = boundedInteger(options.maxFieldBytes ?? 4096, 64 * 1024, 'field bytes');
  const wire = boundedInteger(
    options.maxBodyBytes ?? Math.min(32 * 1024 * 1024, total + fields * fieldBytes + 64 * 1024),
    32 * 1024 * 1024,
    'multipart wire bytes',
  );
  const allowed = new Set(options.allowedMimeTypes);
  const permitted = options.allowedFields && new Set(options.allowedFields);
  if (
    !validField(field) ||
    !allowed.size ||
    [...allowed].some((m) => !validMime(m)) ||
    (permitted && [...permitted].some((f) => !validField(f)))
  )
    throw new TypeError('Invalid multipart policy');
  const sniff = options.sniff ?? sniffUploadMime,
    scan = options.scan;
  const budget = policyBudget(options, 5000);
  const name = 'multer';
  let multer;
  try {
    ({ default: multer } = await import(name));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ERR_MODULE_NOT_FOUND')
      throw new Error('Optional middleware peer "multer" is required; install multer', {
        cause: error,
      });
    throw error;
  }
  const parser = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: max,
      files: count,
      fields,
      fieldSize: fieldBytes,
      fieldNameSize: 64,
      parts: count + fields + 1,
    },
    fileFilter: (
      _req: unknown,
      file: { mimetype: string },
      cb: (e: Error | null, ok?: boolean) => void,
    ) => (allowed.has(file.mimetype) ? cb(null, true) : cb(uploadMismatch())),
  }).array(field, count);
  const capture = captureRawBody({ maxBytes: wire, timeoutMs: options.bodyTimeoutMs ?? 15000 });
  return (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!/^multipart\/form-data\s*;/i.test(singletonHeader(req, 'content-type') ?? ''))
        throw new HttpError('UNSUPPORTED_MEDIA_TYPE', 'Multipart form required', 415);
    } catch (error) {
      return next(error);
    }
    return capture(req, res, (error) => {
      if (error) return next(error);
      if (res.destroyed || res.writableEnded || req.saplingSignal?.aborted) return;
      const controller = new AbortController(),
        parent = req.saplingSignal;
      const stop = () => controller.abort();
      res.once('close', stop);
      req.once('aborted', stop);
      parent?.addEventListener('abort', stop, { once: true });
      if (parent?.aborted) stop();
      const bytes = capturedBody(req);
      // Multer only receives bounded bytes; malformed multipart cannot trigger unbounded drain.
      const replay = Object.assign(Readable.from([bytes]), {
        headers: { ...req.headers, 'content-length': String(bytes.length) },
      });
      delete replay.headers['transfer-encoding'];
      void new Promise<{ files: MemoryUpload[]; body: Record<string, unknown> }>(
        (resolve, reject) => {
          parser(replay, res, (error: unknown) => {
            if (error) return reject(error);
            const r = replay as unknown as { files: MemoryUpload[]; body: Record<string, unknown> };
            resolve(r);
          });
        },
      )
        .then(async ({ files, body }) => {
          if (!Array.isArray(files) || !files.length || files.length > count) throw invalid();
          if (files.reduce((sum, f) => sum + f.size, 0) > total) throw oversized();
          for (const [key, value] of Object.entries(body)) {
            if (
              !validField(key) ||
              (permitted && !permitted.has(key)) ||
              typeof value !== 'string' ||
              Buffer.byteLength(value) > fieldBytes
            )
              throw invalid();
          }
          for (const file of files) {
            if (!file.size || sniff(file.buffer) !== file.mimetype) throw uploadMismatch();
            if (controller.signal.aborted)
              throw new HttpError('UPLOAD_CANCELLED', 'Upload cancelled', 408);
            if (scan) {
              let ok = false;
              try {
                ok = await budget({ saplingSignal: controller.signal }, 'upload.scan', (signal) =>
                  scan({ ...file, buffer: Buffer.from(file.buffer) }, signal),
                );
              } catch {
                throw new HttpError(
                  'UPLOAD_SCAN_UNAVAILABLE',
                  'Upload inspection unavailable',
                  503,
                );
              }
              if (ok !== true) throw new HttpError('UPLOAD_REJECTED', 'Upload rejected', 422);
            }
          }
          if (res.destroyed || res.writableEnded || req.saplingSignal?.aborted) return;
          req.body = body;
          uploads.set(req, Object.freeze(files));
          if (count === 1) req.file = files[0];
          else req.files = files;
          next();
        })
        .catch((error) => {
          if (res.destroyed || res.writableEnded) return;
          // Multer's LIMIT_* errors use the central normalizer; parser text is never exposed.
          if (
            error instanceof HttpError ||
            (typeof error?.code === 'string' && error.code.startsWith('LIMIT_'))
          )
            next(error);
          else next(invalid());
        })
        .finally(() => {
          res.removeListener('close', stop);
          req.removeListener('aborted', stop);
          parent?.removeEventListener('abort', stop);
        });
    });
  };
}
