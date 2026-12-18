import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { boundedInteger, policyBudget, type PolicyBudgetOptions } from '../reliability/budget.js';
import { disableCompression } from './compression.js';

export interface DownloadSource {
  /** Host-authorized filename, not a filesystem path. */
  filename: string;
  size: number;
  open(signal: AbortSignal): Readable;
}
/** Private attachment only. Mount AFTER tenant/resource authorization; no ranges or inline execution. */
export function streamedDownload(
  resolve: (req: Request, signal: AbortSignal) => DownloadSource | Promise<DownloadSource>,
  options: PolicyBudgetOptions & { maxBytes: number; streamTimeoutMs?: number },
): Middleware {
  const max = boundedInteger(options.maxBytes, 1024 * 1024 * 1024, 'download bytes');
  const wait = boundedInteger(options.streamTimeoutMs ?? 60000, 3600000, 'download timeout');
  const budget = policyBudget(options, 5000);
  return async (req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store, no-transform');
    disableCompression(req, res, () => {});
    const controller = new AbortController(),
      parent = req.saplingSignal;
    const cancel = () => controller.abort();
    res.once('close', cancel);
    req.once('aborted', cancel);
    parent?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(cancel, wait);
    timer.unref();
    try {
      if (parent?.aborted || req.aborted || res.destroyed) return;
      if (!['GET', 'HEAD'].includes(req.method ?? '')) {
        res.setHeader('Allow', 'GET, HEAD');
        throw new HttpError('METHOD_NOT_ALLOWED', 'Method not allowed', 405);
      }
      if (req.headers.range !== undefined)
        throw new HttpError('RANGE_UNSUPPORTED', 'Range not supported', 416);
      const source = await budget(
        { saplingSignal: controller.signal },
        'download.resolve',
        (signal) => resolve(req, signal),
      );
      if (
        !/^[A-Za-z0-9][A-Za-z0-9._ -]{0,127}$/.test(source.filename) ||
        !Number.isSafeInteger(source.size) ||
        source.size < 0 ||
        source.size > max
      )
        throw new HttpError('INVALID_DOWNLOAD', 'Invalid download metadata', 500);
      if (res.destroyed || res.writableEnded) return;
      if (controller.signal.aborted)
        throw new HttpError('DOWNLOAD_TIMEOUT', 'Download cancelled', 504);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', 'attachment; filename="' + source.filename + '"');
      res.setHeader('Content-Length', source.size);
      res.setHeader('Accept-Ranges', 'none');
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      let bytes = 0;
      const counter = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          bytes += chunk.length;
          if (bytes > source.size) callback(new Error('Download length mismatch'));
          else callback(null, chunk);
        },
        flush(callback) {
          callback(bytes === source.size ? undefined : new Error('Download length mismatch'));
        },
      });
      await pipeline(source.open(controller.signal), counter, res, { signal: controller.signal });
    } catch (error) {
      if (res.destroyed || res.writableEnded) return;
      if (res.headersSent) res.destroy();
      else {
        res.removeHeader('Content-Length');
        res.removeHeader('Content-Disposition');
        next(error);
      }
    } finally {
      clearTimeout(timer);
      res.removeListener('close', cancel);
      req.removeListener('aborted', cancel);
      parent?.removeEventListener('abort', cancel);
    }
  };
}
