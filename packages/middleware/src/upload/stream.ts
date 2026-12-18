import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm, open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { boundedInteger, policyBudget, type PolicyBudgetOptions } from '../reliability/budget.js';
import { bodyFraming } from '../security/ingress.js';
import { singletonHeader } from '../security/headers.js';
import { json } from '../response/json.js';
import { disableCompression } from '../response/compression.js';
import { sniffUploadMime, uploadMismatch, validMime, type SniffMime } from './multipart.js';

export interface QuarantinedUpload {
  readonly mimeType: string;
  readonly size: number;
  /** New bounded-lifetime stream. Do not retain after callback returns. */
  open(): Readable;
}
export interface StreamUploadOptions extends PolicyBudgetOptions {
  maxBytes: number;
  allowedMimeTypes: readonly string[];
  /** Trusted, non-public directory with enforced disk quota; OS temp by default. */
  quarantineDirectory?: string;
  prefixBytes?: number;
  bodyTimeoutMs?: number;
  sniff?: SniffMime;
  /** Mandatory full-file inspection before handing off to host storage. */
  scan: (file: QuarantinedUpload, signal: AbortSignal) => boolean | Promise<boolean>;
  /** Cleanup faults need an operator signal, not the path or exception. */
  onCleanupFailure?: () => void;
}
/** Terminal raw-body stream route. Handler owns durable storage, transactional commit and compensation.
 * Middleware owns the private temporary file and deletes it on every exit, including disconnect.
 */
export function streamUpload(
  options: StreamUploadOptions,
  consume: (
    file: QuarantinedUpload,
    req: Request,
    signal: AbortSignal,
  ) => unknown | Promise<unknown>,
): Middleware {
  const max = boundedInteger(options.maxBytes, 1024 * 1024 * 1024, 'stream upload bytes');
  const prefix = boundedInteger(options.prefixBytes ?? 8192, 65536, 'sniff bytes');
  const timeout = boundedInteger(options.bodyTimeoutMs ?? 30000, 300000, 'upload deadline');
  const allowed = new Set(options.allowedMimeTypes);
  if (
    !allowed.size ||
    [...allowed].some((m) => !validMime(m)) ||
    typeof options.scan !== 'function'
  )
    throw new TypeError('Invalid stream upload policy');
  const root = options.quarantineDirectory ?? tmpdir(),
    scan = options.scan,
    sniff = options.sniff ?? sniffUploadMime;
  const budget = policyBudget(options, 10000);
  const storageBudget = policyBudget({ timeoutMs: timeout, onPolicyEvent: options.onPolicyEvent });
  return async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    disableCompression(req, res, () => {});
    const controller = new AbortController();
    const parent = req.saplingSignal;
    const cancel = () => controller.abort(new Error('Upload cancelled'));
    let dir: string | undefined;
    let active = true;
    let result: unknown;
    let accepted = false;
    let failure: unknown;
    const readers = new Set<Readable>();
    const destroyReaders = () => {
      for (const reader of readers) reader.destroy();
    };
    const stop = () => {
      cancel();
      active = false;
      destroyReaders();
    };
    const timer = setTimeout(stop, timeout);
    timer.unref();
    req.once('aborted', stop);
    res.once('close', stop);
    parent?.addEventListener('abort', stop, { once: true });
    try {
      if (parent?.aborted || req.aborted || res.destroyed) return;
      const mime = singletonHeader(req, 'content-type')?.toLowerCase() ?? '';
      if (!allowed.has(mime)) throw uploadMismatch();
      const length = bodyFraming(req, max);
      if (
        req.body !== undefined ||
        req.readableEnded ||
        req.readableDidRead ||
        req.readableEncoding ||
        req.readableFlowing === true
      )
        throw new HttpError('INVALID_UPLOAD_STREAM', 'Unconsumed upload stream required', 400);
      dir = await mkdtemp(join(root, 'sapling-upload-'));
      const path = join(dir, 'payload');
      let size = 0;
      const counter = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          size += chunk.length;
          if (size > max) callback(new HttpError('PAYLOAD_TOO_LARGE', 'Upload too large', 413));
          else callback(null, chunk);
        },
      });
      await pipeline(req, counter, createWriteStream(path, { flags: 'wx', mode: 0o600 }), {
        signal: controller.signal,
      });
      if (!size || (length !== undefined && length !== size))
        throw new HttpError('INVALID_UPLOAD', 'Invalid upload', 400);
      const fd = await open(path, 'r');
      try {
        const bytes = Buffer.alloc(Math.min(prefix, size));
        const { bytesRead } = await fd.read(bytes, 0, bytes.length, 0);
        if (sniff(bytes.subarray(0, bytesRead)) !== mime) throw uploadMismatch();
      } finally {
        await fd.close();
      }
      const file: QuarantinedUpload = Object.freeze({
        mimeType: mime,
        size,
        open() {
          if (!active || controller.signal.aborted) throw new Error('Quarantine closed');
          const read = createReadStream(path);
          readers.add(read);
          read.once('close', () => readers.delete(read));
          return read;
        },
      });
      let approved = false;
      try {
        approved = await budget({ saplingSignal: controller.signal }, 'upload.scan', (signal) =>
          scan(file, signal),
        );
      } catch {
        throw new HttpError('UPLOAD_SCAN_UNAVAILABLE', 'Upload inspection unavailable', 503);
      }
      if (approved !== true) throw new HttpError('UPLOAD_REJECTED', 'Upload rejected', 422);
      if (controller.signal.aborted)
        throw new HttpError('UPLOAD_CANCELLED', 'Upload cancelled', 408);
      // Host storage handles transactional durability and never publishes unscanned bytes.
      result = await storageBudget({ saplingSignal: controller.signal }, 'upload.store', (signal) =>
        consume(file, req, signal),
      );
      if (controller.signal.aborted)
        throw new HttpError('UPLOAD_CANCELLED', 'Upload cancelled', 408);
      accepted = true;
    } catch (error) {
      failure = controller.signal.aborted
        ? new HttpError('UPLOAD_CANCELLED', 'Upload cancelled', 408)
        : (error ?? new HttpError('UPLOAD_FAILED', 'Upload failed', 500));
    } finally {
      active = false;
      const closing = [...readers].map(
        (reader) =>
          new Promise<void>((resolve) => {
            if (reader.closed) resolve();
            else reader.once('close', resolve);
          }),
      );
      destroyReaders();
      await Promise.all(closing);
      clearTimeout(timer);
      req.removeListener('aborted', stop);
      res.removeListener('close', stop);
      parent?.removeEventListener('abort', stop);
      if (dir)
        try {
          await rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
        } catch {
          try {
            options.onCleanupFailure?.();
          } catch {}
        }
    }
    if (!accepted && failure !== undefined && !res.destroyed && !res.writableEnded) {
      next(failure);
      return;
    }
    if (accepted && !controller.signal.aborted && !res.destroyed && !res.writableEnded) {
      try {
        json(res, 201, result);
      } catch (error) {
        next(error);
      }
    }
  };
}
